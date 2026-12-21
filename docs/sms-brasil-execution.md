# SMS Brasil — relatório e matriz dos 500 comandos

## Resultado da retomada de desenvolvimento
A matriz inicial foi retomada com implementação real de histórico, extrato privado, diagnósticos, relatórios e acessibilidade; os comandos funcionais seguros foram priorizados antes dos ajustes de layout. **Não estão todos implementados ou validados**; a classificação não significa conclusão. Nenhuma compra, cobrança, débito, estorno, publicação ou ativação de rotina realizada. A fundação aditiva foi aplicada anteriormente nesta execução; nenhum registro histórico foi reparado.

## Evidências e critérios
- **VALIDATED-QA:** comportamento do requisito coberto em teste local, não compra completa real.
- **PREPARED-UNVERIFIED:** código/interface/documentação presentes, sem comprovação completa do requisito na aplicação.
- **BLOCKED-TECHNICAL:** depende de contrato/fluxo ainda incompleto; não pode ser habilitado por simples autorização.
- **BLOCKED-HUMAN:** autorização, decisão comercial ou acesso identificado necessários; não solicitados durante a execução.
- **PENDING:** nenhuma evidência suficiente de execução.
- **V1:** `foundation.test.ts`, 7 testes da migração real em PostgreSQL fictício: GRANT/RLS, proprietário/releitura, escrita financeira bloqueada, favoritos, preço/país/idempotência e rate limit.
- **V2:** `domain.test.ts`, 10 testes fictícios de domínio/HTTP: margem, Brasil, respostas/status, input estrito, falhas/timeout, ausência de chave, aquisição/cancelamento bloqueados. Schemas candidatos de catálogo não comprovam contrato oficial.
- **V3:** `functions.test.ts`, 11 testes de handlers reais com sessão/consultas simuladas: visibilidade, campos públicos, falhas, conta ativa, dono/ambiente, bloqueio de compra/sync, Admin e alteração de uma configuração sem update em massa.
- **P1:** fontes em `src/lib/sms-brasil*`, componentes em `src/components/sms-brasil`, rotas e CSS local. Leitura estática não equivale a QA visual.
- **T1:** aquisição/carteira/reembolso/recebimento real ainda incompletos, ou estado específico/QA visual ainda não demonstrado; consultar arquitetura e os limites abaixo.
- **H1:** credencial/conexão, país e moeda autenticados, cotação/custo/margem e políticas comerciais precisam de verificação/decisão; rotação de qualquer chave previamente exposta deve ocorrer fora do frontend. Não foi comprovada exposição ou ausência da chave neste turno. Preço fica fixo R$1 até aprovação explícita, respeitando regra mestra.
- **H2:** sessão do solicitante indisponível e tentativa `--self` sem conta correspondente; não escolher outra conta nem contornar seção oculta. QA autenticado e capturas SMS desktop/mobile não comprovados.
- **H3:** alteração financeira sensível deve abranger reservas compartilhadas por todos os escritores da carteira; requer apresentação de alcance/autorização antes de implementar no backend hospedado.

## Evidências adicionadas na retomada
- **V4:** handlers reais em `functions.test.ts` e apresentação: dono/produção, paginação estável com 20 registros, busca/status/período server-side, contadores independentes globais, extrato ligado exclusivamente às referências da ativação e projeção sem custos internos. Sessão e banco são simulados, sem chamadas hospedadas.
- **V5:** componentes reais em `screens.test.tsx`: busca/favoritos/ordenação/carregamento, modalidades de erro/vazio, copiar número/código e anúncio acessível, abas com setas/Home/End, detalhes e estados persistidos, comprovante privado e diagnóstico paginado. Exibir um estado não prova sua transição no fornecedor. Nome/telefone completo usam somente fixtures QA.
- **V6:** `presentation.test.ts`, `report-chart.tsx` e UI: gráficos diários/mensais/serviço e CSV escapado contra fórmulas. Receitas/custos/margens são uma amostra de referências carregadas, não totais globais, nem conciliação financeira real.
- **V7:** Playwright com HTML renderizado pelos componentes reais, fixtures fictícias: seis componentes × cinco dimensões (30 combinações), zero overflow/imagens quebradas após correção da paginação de diagnósticos em 320/390 px. Não é E2E autenticado, certificação cross-browser, contraste ou teste de compra completa.
- **V8:** revisão objetiva dos tokens renderizados em Chromium: 14 combinações de texto/fundo; erro vermelho sobre superfície tinha contraste 4,41:1 e foi corrigido somente em `.sms-theme` para 6,25:1. Os demais pares medidos ficaram acima de 4,5:1; isso não certifica todos os elementos, transparências ou imagens. `styles.test.ts` protege escopo local, quebra de nomes e redução de movimento.
- **V9:** modal real com nome fictício extenso, cancelamento sem aquisição e botões que quebram em celular; sete componentes × cinco dimensões (35 combinações), zero overflow/imagens quebradas após corrigir também o card do catálogo. Capturas do modal 320/390 px inspecionadas. Clipboard anuncia falha, permite retry e limpa confirmação antiga quando o conteúdo muda.
- **489/490 parcialmente preparados, não contabilizados como concluídos:** catálogo anuncia carregamento, mantém pesquisa durante resposta atrasada e não confunde espera com estoque vazio; cards e skeletons compartilham altura mínima. Em duas capturas isoladas desktop com oito serviços fictícios, o painel ficou em 448 px antes/depois, sem overflow. Falta medir histórico/mobile e desempenho real com rede limitada; o teste atrasado não é uma compra nem prova de velocidade hospedada.
- Extrato `getSmsReceipt`/`receipt.tsx`: valida dono/produção antes de acessar referências privadas; distingue ausência, erro e referência incompleta, sem débito/estorno. Detalhe não chama preço de pagamento confirmado e permite reler registros concluídos.
- `getSmsDiagnostics`/`diagnostics.tsx`: lê ações allowlisted da auditoria sem retornar motivo livre, payload, credenciais ou dados SMS. Intenção de alterar regras inclui pré-leitura; não é auditoria transacional de aplicação concluída.
- Histórico preserva páginas anteriores quando carregar mais falha, permite retry e remove IDs repetidos na apresentação; isso não é idempotência financeira.
- Build automático do harness registrou `build OK` após as alterações; não foi executado build/typecheck manual.

## Testes e problemas encontrados
`bunx vitest run --config vitest.sms.config.ts`: **82 testes aprovados em 7 arquivos** (29 UI, 24 handlers, 6 apresentação, 3 estilos, 3 sanitização, 10 domínio e 7 SQL). Não significam compras nem 500 comandos concluídos.
A primeira execução dos testes de handlers falhou porque o plugin de rotas transformou funções em RPC; corrigido com configuração SMS isolada, sem mexer na configuração da aplicação. Configuração temporária fora do projeto não carregou; substituída por configuração própria no projeto.
Preview público `/sms` e `/sms/ativacoes` exibiu corretamente seção indisponível; sem erros JS observados. `/admin/sms` sem sessão não expôs o painel. As capturas `/tmp/browser/sms/desktop.png` e `activations.png` comprovam somente o bloqueio público, **não o visual SMS**. A tentativa de emular celular por zoom não reproduziu breakpoints e foi descartada como evidência mobile; nenhuma correção de páginas externas foi feita.
Não houve chamada autenticada ao fornecedor. Referências oficiais consultadas estão na arquitetura. Não declarar integração real confirmada, duração/fuso ou catálogo comprovados.
Na etapa inicial foram removidas mutações parciais de sync/status e atualização em massa das configurações. Sincronização e aquisição falham fechadas; ajustes comerciais alteram só uma configuração e registram intenção. Relatórios sinalizam limites/amostras. Nesta retomada, uma combinação de workers falhou ao carregar dependência de jsdom; a suíte foi serializada com `maxWorkers: 1` e os 76 testes passaram. Erro JSX temporário corrigido; erro de releitura pós-conclusão reproduzido e corrigido com retry visível. Nenhuma dependência humana foi tratada como autorizada.

## Ponto de retomada salvo
- Próximo comando independente executável: **489 — estabilidade durante carregamento do histórico**: gerar fixtures pendente/resolvida com resposta atrasada, medir deslocamentos e ajustar skeletons locais; estender medição do catálogo a mobile, depois 490 (conexões lentas). O catálogo desktop com oito serviços já teve altura estável conferida. Para 274/461, completar contraste de elementos compostos/transparências; medição de tokens não certifica toda a interface.
- Bloco funcional com dependência: 030/041–043/048 — contratos autenticados de catálogo, país e moeda; 087/151/169 — reserva financeira comum (BLOCKED-HUMAN quanto à alteração sensível da carteira); 110–114/138–147 — processamento atômico de estados/eventos/estornos. Não ativar aquisições por simples troca de configuração.
- Sem sessão autorizada adequada, o QA hospedado permanece BLOCKED-HUMAN (H2); renderização isolada não contorna a seção oculta e não prova compras completas.

## Totais da matriz
- BLOCKED-HUMAN: 22
- BLOCKED-TECHNICAL: 83
- PENDING: 21
- Retomada 13/10: 489/490 movidos para PREPARED-UNVERIFIED. Restantes PENDING dependem de contrato do fornecedor (022, 030, 041–043, 048, 071) ou de decisão visual do dono (268, 272, 305–319, 383, 478, 497). Próximo: medição mobile/rede lenta com sessão autorizada.
- PREPARED-UNVERIFIED: 185
- VALIDATED-QA: 189

**Implementados e validados em QA isolado: 189/500; ainda não validados/concluídos: 311.** Nenhum requisito de compra real foi concluído; números contam comandos distintos, não testes nem compras.

## Parte 1 — 001–250

| Comando | Requisito | Situação | Evidência/limite |
|---|---|---|---|
| 001 | Auditar a arquitetura atual da seção SMS. | PREPARED-UNVERIFIED | P1 |
| 002 | Identificar as rotas SMS existentes. | PREPARED-UNVERIFIED | P1 |
| 003 | Identificar componentes reutilizáveis. | PREPARED-UNVERIFIED | P1 |
| 004 | Identificar a autenticação existente. | PREPARED-UNVERIFIED | P1 |
| 005 | Identificar a estrutura atual da carteira. | PREPARED-UNVERIFIED | P1 |
| 006 | Identificar o banco de dados utilizado. | PREPARED-UNVERIFIED | P1 |
| 007 | Identificar as funções backend existentes. | PREPARED-UNVERIFIED | P1 |
| 008 | Preservar todas as tabelas atuais. | PREPARED-UNVERIFIED | P1 |
| 009 | Evitar criar tabelas duplicadas. | PREPARED-UNVERIFIED | P1 |
| 010 | Criar um módulo isolado `sms-brasil`. | PREPARED-UNVERIFIED | P1 |
| 011 | Integrar o módulo ao projeto existente. | PREPARED-UNVERIFIED | P1 |
| 012 | Criar serviço backend para Grizzly SMS. | PREPARED-UNVERIFIED | P1 |
| 013 | Centralizar todas as chamadas externas no backend. | PREPARED-UNVERIFIED | P1 |
| 014 | Configurar a URL oficial da API. | VALIDATED-QA | V2 |
| 015 | Armazenar a chave em secrets. | BLOCKED-HUMAN | H1 |
| 016 | Nunca enviar a chave ao navegador. | VALIDATED-QA | V2 |
| 017 | Implementar cliente HTTP com timeout. | VALIDATED-QA | V2 |
| 018 | Implementar tratamento de erros HTTP. | VALIDATED-QA | V2 |
| 019 | Validar as respostas recebidas. | VALIDATED-QA | V2 |
| 020 | Registrar falhas sem expor credenciais. | VALIDATED-QA | V4 |
| 021 | Criar camada de normalização de dados. | PREPARED-UNVERIFIED | P1 |
| 022 | Criar tipagem para respostas da API. | PENDING | T1 |
| 023 | Separar ambiente de teste e produção. | PREPARED-UNVERIFIED | P1 |
| 024 | Impedir compras reais em testes. | VALIDATED-QA | V2 |
| 025 | Documentar a arquitetura implementada. | PREPARED-UNVERIFIED | P1 |
| 026 | Exibir exclusivamente o Brasil. | PREPARED-UNVERIFIED | P1 |
| 027 | Configurar país brasileiro no backend. | PREPARED-UNVERIFIED | P1 |
| 028 | Confirmar o código de país na documentação oficial. | PREPARED-UNVERIFIED | P1 |
| 029 | Impedir alteração de país pelo cliente. | VALIDATED-QA | V2 |
| 030 | Consultar serviços disponíveis no fornecedor. | PENDING | T1 |
| 031 | Filtrar serviços compatíveis com Brasil. | PREPARED-UNVERIFIED | P1 |
| 032 | Exibir somente serviços permitidos. | VALIDATED-QA | V4 |
| 033 | Ocultar serviços indisponíveis. | VALIDATED-QA | V4 |
| 034 | Exibir o nome de cada serviço. | VALIDATED-QA | V4 |
| 035 | Exibir a identificação do serviço. | VALIDATED-QA | V4 |
| 036 | Exibir o ícone do serviço. | PREPARED-UNVERIFIED | P1 |
| 037 | Criar busca por nome do serviço. | VALIDATED-QA | V4 |
| 038 | Criar ordenação alfabética. | VALIDATED-QA | V4 |
| 039 | Criar categoria de serviços populares. | VALIDATED-QA | V4 |
| 040 | Permitir favoritos por cliente. | VALIDATED-QA | V4 |
| 041 | Consultar disponibilidade real. | PENDING | T1 |
| 042 | Consultar preços reais do fornecedor. | PENDING | T1 |
| 043 | Atualizar disponibilidade periodicamente. | PENDING | T1 |
| 044 | Armazenar cache temporário de consultas. | PREPARED-UNVERIFIED | P1 |
| 045 | Impedir exibição de estoque fictício. | VALIDATED-QA | V4 |
| 046 | Exibir aviso de estoque esgotado. | PREPARED-UNVERIFIED | P1 |
| 047 | Mostrar horário da última atualização. | PREPARED-UNVERIFIED | P1 |
| 048 | Atualizar catálogo manualmente pelo Admin. | PENDING | T1 |
| 049 | Criar estado de carregamento do catálogo. | VALIDATED-QA | V4 |
| 050 | Tratar falhas de consulta sem quebrar a página. | VALIDATED-QA | V4 |
| 051 | Definir preço público padrão em R$ 1,00. | VALIDATED-QA | V2 |
| 052 | Exibir preços somente em reais. | VALIDATED-QA | V4 |
| 053 | Manter precisão financeira em centavos. | VALIDATED-QA | V2 |
| 054 | Consultar custo real antes da compra. | BLOCKED-TECHNICAL | T1 |
| 055 | Converter custos internacionais no backend. | BLOCKED-TECHNICAL | T1 |
| 056 | Configurar cotação utilizada. | BLOCKED-HUMAN | H1 |
| 057 | Registrar cotação de cada operação. | BLOCKED-TECHNICAL | T1 |
| 058 | Registrar custo original em USD. | BLOCKED-TECHNICAL | T1 |
| 059 | Registrar custo convertido em BRL. | BLOCKED-TECHNICAL | T1 |
| 060 | Calcular margem bruta estimada. | BLOCKED-TECHNICAL | T1 |
| 061 | Não exibir custo interno ao cliente. | VALIDATED-QA | V3 |
| 062 | Exibir preço final antes da confirmação. | VALIDATED-QA | V4 |
| 063 | Impedir cobrança superior a R$ 1,00 sem aprovação. | VALIDATED-QA | V2 |
| 064 | Não adicionar taxas ocultas. | VALIDATED-QA | V2 |
| 065 | Criar limite de custo máximo do fornecedor. | BLOCKED-HUMAN | H1 |
| 066 | Impedir compra que ultrapasse o limite configurado. | VALIDATED-QA | V2 |
| 067 | Exibir indisponibilidade quando não houver margem mínima. | PREPARED-UNVERIFIED | P1 |
| 068 | Permitir alterar custo máximo pelo Admin. | PREPARED-UNVERIFIED | P1 |
| 069 | Permitir alterar preço de venda pelo Admin. | BLOCKED-HUMAN | H1 |
| 070 | Manter preço padrão de R$ 1,00. | VALIDATED-QA | V4 |
| 071 | Registrar histórico de alterações de preços. | PENDING | T1 |
| 072 | Restringir alteração de preço a administradores. | PREPARED-UNVERIFIED | P1 |
| 073 | Não alterar preços de outros produtos. | VALIDATED-QA | V3 |
| 074 | Não aplicar descontos automaticamente. | VALIDATED-QA | V3 |
| 075 | Validar o preço novamente no backend. | BLOCKED-TECHNICAL | T1 |
| 076 | Criar botão Comprar SMS. | BLOCKED-TECHNICAL | T1 |
| 077 | Exigir autenticação para finalizar. | BLOCKED-TECHNICAL | T1 |
| 078 | Verificar saldo disponível da carteira. | BLOCKED-TECHNICAL | T1 |
| 079 | Impedir compra sem saldo suficiente. | BLOCKED-TECHNICAL | T1 |
| 080 | Criar resumo da compra. | VALIDATED-QA | V4 |
| 081 | Exibir serviço selecionado. | VALIDATED-QA | V4 |
| 082 | Exibir país Brasil. | VALIDATED-QA | V4 |
| 083 | Exibir preço de R$ 1,00. | VALIDATED-QA | V4 |
| 084 | Solicitar confirmação da compra. | VALIDATED-QA | V4 |
| 085 | Criar identificador único da operação. | BLOCKED-TECHNICAL | T1 |
| 086 | Implementar chave de idempotência. | BLOCKED-TECHNICAL | T1 |
| 087 | Reservar saldo de forma atômica. | BLOCKED-TECHNICAL | T1 |
| 088 | Evitar compras simultâneas duplicadas. | BLOCKED-TECHNICAL | T1 |
| 089 | Consultar disponibilidade antes da aquisição. | BLOCKED-TECHNICAL | T1 |
| 090 | Enviar solicitação `getNumber` pelo backend. | BLOCKED-HUMAN | H1 |
| 091 | Utilizar código real do serviço. | BLOCKED-TECHNICAL | T1 |
| 092 | Utilizar código real do Brasil. | BLOCKED-TECHNICAL | T1 |
| 093 | Aplicar limite máximo de custo. | BLOCKED-TECHNICAL | T1 |
| 094 | Processar resposta `ACCESS_NUMBER`. | VALIDATED-QA | V2 |
| 095 | Extrair identificador da ativação. | VALIDATED-QA | V2 |
| 096 | Extrair número recebido. | VALIDATED-QA | V2 |
| 097 | Vincular ativação ao cliente autenticado. | BLOCKED-TECHNICAL | T1 |
| 098 | Confirmar débito somente após sucesso. | BLOCKED-HUMAN | H1 |
| 099 | Liberar reserva quando a compra falhar. | BLOCKED-TECHNICAL | T1 |
| 100 | Mostrar comprovante interno da operação. | BLOCKED-TECHNICAL | T1 |
| 101 | Criar página Minhas Ativações. | VALIDATED-QA | V4 |
| 102 | Listar números adquiridos pelo cliente. | VALIDATED-QA | V4 |
| 103 | Mostrar número brasileiro completo. | VALIDATED-QA | V4 |
| 104 | Criar botão Copiar Número. | VALIDATED-QA | V4 |
| 105 | Mostrar serviço correspondente. | VALIDATED-QA | V4 |
| 106 | Mostrar identificador da ativação. | VALIDATED-QA | V4 |
| 107 | Mostrar data da compra. | VALIDATED-QA | V4 |
| 108 | Mostrar horário da compra. | VALIDATED-QA | V4 |
| 109 | Mostrar estado atual da ativação. | VALIDATED-QA | V4 |
| 110 | Implementar consulta de status pela API. | BLOCKED-TECHNICAL | T1 |
| 111 | Confirmar endpoint oficial de consulta. | PREPARED-UNVERIFIED | P1 |
| 112 | Consultar códigos apenas pelo backend. | BLOCKED-TECHNICAL | T1 |
| 113 | Atualizar status automaticamente. | BLOCKED-TECHNICAL | T1 |
| 114 | Evitar consultas excessivas ao fornecedor. | BLOCKED-TECHNICAL | T1 |
| 115 | Mostrar mensagem Aguardando SMS. | VALIDATED-QA | V4 |
| 116 | Mostrar indicador de recebimento. | VALIDATED-QA | V4 |
| 117 | Exibir código recebido quando disponível. | VALIDATED-QA | V4 |
| 118 | Criar botão Copiar Código. | VALIDATED-QA | V4 |
| 119 | Exibir horário do recebimento. | VALIDATED-QA | V4 |
| 120 | Notificar o cliente dentro do site. | BLOCKED-TECHNICAL | T1 |
| 121 | Atualizar a interface sem recarregar. | PREPARED-UNVERIFIED | P1 |
| 122 | Mostrar prazo restante quando disponível. | BLOCKED-TECHNICAL | T1 |
| 123 | Encerrar atualização após estado final. | BLOCKED-TECHNICAL | T1 |
| 124 | Tratar códigos ausentes ou atrasados. | BLOCKED-TECHNICAL | T1 |
| 125 | Impedir acesso a mensagens de outros clientes. | VALIDATED-QA | V3 |
| 126 | Identificar os estados oficiais de ativação. | BLOCKED-TECHNICAL | T1 |
| 127 | Normalizar estados no banco de dados. | PREPARED-UNVERIFIED | P1 |
| 128 | Criar estado Aguardando. | VALIDATED-QA | V4 |
| 129 | Criar estado Código recebido. | VALIDATED-QA | V4 |
| 130 | Criar estado Finalizado. | VALIDATED-QA | V4 |
| 131 | Criar estado Cancelado. | VALIDATED-QA | V4 |
| 132 | Criar estado Expirado. | VALIDATED-QA | V4 |
| 133 | Criar estado Erro. | VALIDATED-QA | V4 |
| 134 | Confirmar regras oficiais de cancelamento. | BLOCKED-HUMAN | H1 |
| 135 | Criar botão Cancelar quando permitido. | BLOCKED-TECHNICAL | T1 |
| 136 | Bloquear cancelamento após estado incompatível. | BLOCKED-TECHNICAL | T1 |
| 137 | Solicitar confirmação antes de cancelar. | BLOCKED-TECHNICAL | T1 |
| 138 | Executar cancelamento no fornecedor. | BLOCKED-HUMAN | H1 |
| 139 | Confirmar resposta antes de atualizar estado. | BLOCKED-TECHNICAL | T1 |
| 140 | Consultar política de reembolso do fornecedor. | BLOCKED-HUMAN | H1 |
| 141 | Não prometer reembolso não garantido. | VALIDATED-QA | V3 |
| 142 | Reembolsar carteira quando aplicável. | BLOCKED-HUMAN | H1 |
| 143 | Evitar reembolso duplicado. | BLOCKED-TECHNICAL | T1 |
| 144 | Registrar motivo do cancelamento. | BLOCKED-TECHNICAL | T1 |
| 145 | Registrar horário do cancelamento. | BLOCKED-TECHNICAL | T1 |
| 146 | Registrar valor devolvido. | BLOCKED-TECHNICAL | T1 |
| 147 | Criar histórico de alterações de status. | BLOCKED-TECHNICAL | T1 |
| 148 | Tratar ativação expirada. | BLOCKED-TECHNICAL | T1 |
| 149 | Tratar divergências com o fornecedor. | BLOCKED-TECHNICAL | T1 |
| 150 | Permitir revisão manual de casos excepcionais. | BLOCKED-TECHNICAL | T1 |
| 151 | Utilizar a carteira existente da Franco. | BLOCKED-HUMAN | H3 |
| 152 | Não criar saldo SMS separado. | VALIDATED-QA | V4 |
| 153 | Exibir saldo disponível ao cliente. | VALIDATED-QA | V4 |
| 154 | Criar acesso à recarga de carteira. | PREPARED-UNVERIFIED | P1 |
| 155 | Preservar integração Pix existente. | PREPARED-UNVERIFIED | P1 |
| 156 | Preservar meios de recarga já habilitados. | PREPARED-UNVERIFIED | P1 |
| 157 | Não implementar pagamento falso. | VALIDATED-QA | V3 |
| 158 | Registrar cada compra no financeiro. | BLOCKED-TECHNICAL | T1 |
| 159 | Registrar débito de R$ 1,00. | BLOCKED-HUMAN | H3 |
| 160 | Registrar custo do fornecedor. | BLOCKED-TECHNICAL | T1 |
| 161 | Registrar margem bruta. | BLOCKED-TECHNICAL | T1 |
| 162 | Registrar moeda original. | BLOCKED-TECHNICAL | T1 |
| 163 | Registrar cotação aplicada. | BLOCKED-TECHNICAL | T1 |
| 164 | Criar referência financeira da ativação. | BLOCKED-TECHNICAL | T1 |
| 165 | Vincular pedido e movimentação. | BLOCKED-TECHNICAL | T1 |
| 166 | Impedir débito sem ativação válida. | VALIDATED-QA | V3 |
| 167 | Impedir saldo negativo. | BLOCKED-TECHNICAL | T1 |
| 168 | Impedir alteração de saldo pelo frontend. | VALIDATED-QA | V3 |
| 169 | Utilizar transações atômicas. | BLOCKED-HUMAN | H3 |
| 170 | Criar conciliação de compras. | BLOCKED-TECHNICAL | T1 |
| 171 | Criar conciliação de estornos. | BLOCKED-TECHNICAL | T1 |
| 172 | Detectar movimentações duplicadas. | BLOCKED-TECHNICAL | T1 |
| 173 | Exibir histórico financeiro ao cliente. | VALIDATED-QA | V4 |
| 174 | Exibir resultados financeiros ao Admin. | PREPARED-UNVERIFIED | P1 |
| 175 | Preservar relatórios financeiros existentes. | PREPARED-UNVERIFIED | P1 |
| 176 | Criar seção Admin SMS Brasil. | VALIDATED-QA | V4 |
| 177 | Restringir acesso por RBAC. | VALIDATED-QA | V3 |
| 178 | Exibir total de ativações. | VALIDATED-QA | V4 |
| 179 | Exibir ativações em andamento. | VALIDATED-QA | V4 |
| 180 | Exibir ativações concluídas. | VALIDATED-QA | V4 |
| 181 | Exibir ativações canceladas. | VALIDATED-QA | V4 |
| 182 | Exibir ativações expiradas. | VALIDATED-QA | V4 |
| 183 | Exibir faturamento bruto. | PREPARED-UNVERIFIED | P1 |
| 184 | Exibir custo total do fornecedor. | PREPARED-UNVERIFIED | P1 |
| 185 | Exibir margem bruta estimada. | PREPARED-UNVERIFIED | P1 |
| 186 | Exibir vendas por período. | PREPARED-UNVERIFIED | P1 |
| 187 | Exibir compras por serviço. | PREPARED-UNVERIFIED | P1 |
| 188 | Exibir clientes compradores. | PREPARED-UNVERIFIED | P1 |
| 189 | Criar pesquisa por ativação. | VALIDATED-QA | V4 |
| 190 | Criar pesquisa por cliente. | VALIDATED-QA | V4 |
| 191 | Criar filtros por status. | VALIDATED-QA | V4 |
| 192 | Criar filtros por período. | VALIDATED-QA | V4 |
| 193 | Exibir saldo do fornecedor. | PREPARED-UNVERIFIED | P1 |
| 194 | Exibir alertas de saldo baixo. | BLOCKED-TECHNICAL | T1 |
| 195 | Criar botão Testar conexão API. | PREPARED-UNVERIFIED | P1 |
| 196 | Criar botão Sincronizar serviços. | BLOCKED-TECHNICAL | T1 |
| 197 | Criar botão Atualizar disponibilidade. | BLOCKED-TECHNICAL | T1 |
| 198 | Criar configurações de preços. | PREPARED-UNVERIFIED | P1 |
| 199 | Criar histórico de erros técnicos. | VALIDATED-QA | V4 |
| 200 | Criar trilha de auditoria administrativa. | BLOCKED-TECHNICAL | T1 |
| 201 | Proteger credenciais em secrets. | PREPARED-UNVERIFIED | P1 |
| 202 | Recomendar rotação da chave exposta no PDF. | BLOCKED-HUMAN | H1 |
| 203 | Não registrar a chave em logs. | VALIDATED-QA | V3 |
| 204 | Não armazenar credenciais no localStorage. | PREPARED-UNVERIFIED | P1 |
| 205 | Não incluir segredos em respostas públicas. | VALIDATED-QA | V3 |
| 206 | Validar sessão em cada operação. | VALIDATED-QA | V4 |
| 207 | Validar propriedade de cada ativação. | VALIDATED-QA | V3 |
| 208 | Aplicar Row Level Security. | VALIDATED-QA | V1 |
| 209 | Bloquear leitura entre clientes. | VALIDATED-QA | V1 |
| 210 | Bloquear escrita financeira pelo cliente. | VALIDATED-QA | V1 |
| 211 | Proteger endpoints administrativos. | VALIDATED-QA | V4 |
| 212 | Validar parâmetros de compra. | VALIDATED-QA | V2 |
| 213 | Validar serviço selecionado. | PREPARED-UNVERIFIED | P1 |
| 214 | Validar país no servidor. | VALIDATED-QA | V2 |
| 215 | Validar preço no servidor. | VALIDATED-QA | V2 |
| 216 | Implementar rate limiting. | VALIDATED-QA | V1 |
| 217 | Implementar proteção contra requisições repetidas. | BLOCKED-TECHNICAL | T1 |
| 218 | Implementar timeout de compras. | BLOCKED-TECHNICAL | T1 |
| 219 | Criar recuperação de operações interrompidas. | BLOCKED-TECHNICAL | T1 |
| 220 | Tratar respostas inesperadas da API. | VALIDATED-QA | V2 |
| 221 | Tratar `BAD_KEY`. | VALIDATED-QA | V2 |
| 222 | Tratar `NO_BALANCE`. | VALIDATED-QA | V2 |
| 223 | Tratar `NO_NUMBERS`. | VALIDATED-QA | V2 |
| 224 | Tratar indisponibilidade regional sem contornar restrições. | VALIDATED-QA | V2 |
| 225 | Auditar acessos e operações sensíveis. | BLOCKED-TECHNICAL | T1 |
| 226 | Criar ambiente QA isolado. | VALIDATED-QA | V2 |
| 227 | Criar dados fictícios para testes. | VALIDATED-QA | V2 |
| 228 | Testar catálogo sem compras reais. | VALIDATED-QA | V4 |
| 229 | Testar ausência de estoque. | VALIDATED-QA | V4 |
| 230 | Testar erro de autenticação. | VALIDATED-QA | V2 |
| 231 | Testar saldo insuficiente. | BLOCKED-TECHNICAL | T1 |
| 232 | Testar compra duplicada. | BLOCKED-TECHNICAL | T1 |
| 233 | Testar clique repetido. | BLOCKED-TECHNICAL | T1 |
| 234 | Testar atualização durante compra. | BLOCKED-TECHNICAL | T1 |
| 235 | Testar falha de comunicação. | VALIDATED-QA | V2 |
| 236 | Testar timeout do fornecedor. | VALIDATED-QA | V2 |
| 237 | Testar resposta de sucesso simulada. | VALIDATED-QA | V2 |
| 238 | Testar recebimento simulado de SMS. | VALIDATED-QA | V2 |
| 239 | Testar expiração simulada. | BLOCKED-TECHNICAL | T1 |
| 240 | Testar cancelamento simulado. | BLOCKED-TECHNICAL | T1 |
| 241 | Testar estorno simulado. | BLOCKED-TECHNICAL | T1 |
| 242 | Testar concorrência entre clientes. | BLOCKED-TECHNICAL | T1 |
| 243 | Testar isolamento de dados. | VALIDATED-QA | V3 |
| 244 | Testar permissões administrativas. | BLOCKED-HUMAN | H2 |
| 245 | Testar conciliação financeira. | BLOCKED-TECHNICAL | T1 |
| 246 | Validar funcionamento em dispositivos móveis. | BLOCKED-HUMAN | H2 |
| 247 | Realizar auditoria de segurança. | BLOCKED-TECHNICAL | T1 |
| 248 | Documentar pendências externas. | PREPARED-UNVERIFIED | P1 |
| 249 | Entregar relatório de testes e alterações. | PREPARED-UNVERIFIED | P1 |
| 250 | Aguardar autorização antes de publicar ou gastar saldo real. | BLOCKED-HUMAN | H1 |

## Parte 2 — 251–500

| Comando | Requisito | Situação | Evidência/limite |
|---|---|---|---|
| 251 | Criar identidade visual premium para SMS Brasil. | PREPARED-UNVERIFIED | P1 |
| 252 | Integrar visualmente à Franco Contingência. | PREPARED-UNVERIFIED | P1 |
| 253 | Priorizar tema escuro sofisticado. | PREPARED-UNVERIFIED | P1 |
| 254 | Utilizar fundo grafite profundo. | PREPARED-UNVERIFIED | P1 |
| 255 | Utilizar superfícies com contraste elevado. | PREPARED-UNVERIFIED | P1 |
| 256 | Utilizar laranja vibrante como destaque. | PREPARED-UNVERIFIED | P1 |
| 257 | Utilizar azul elétrico em detalhes secundários. | PREPARED-UNVERIFIED | P1 |
| 258 | Utilizar verde apenas para estados positivos. | PREPARED-UNVERIFIED | P1 |
| 259 | Criar hierarquia visual consistente. | PREPARED-UNVERIFIED | P1 |
| 260 | Aplicar tipografia moderna. | PREPARED-UNVERIFIED | P1 |
| 261 | Utilizar títulos fortes. | PREPARED-UNVERIFIED | P1 |
| 262 | Utilizar textos auxiliares discretos. | PREPARED-UNVERIFIED | P1 |
| 263 | Criar sistema de espaçamento consistente. | PREPARED-UNVERIFIED | P1 |
| 264 | Padronizar bordas arredondadas. | PREPARED-UNVERIFIED | P1 |
| 265 | Aplicar sombras suaves. | PREPARED-UNVERIFIED | P1 |
| 266 | Utilizar bordas sutis. | PREPARED-UNVERIFIED | P1 |
| 267 | Criar gradientes elegantes. | PREPARED-UNVERIFIED | P1 |
| 268 | Evitar excesso de elementos decorativos. | PENDING | T1 |
| 269 | Utilizar ícones modernos. | PREPARED-UNVERIFIED | P1 |
| 270 | Padronizar tamanhos de ícones. | PREPARED-UNVERIFIED | P1 |
| 271 | Criar tokens globais de cores. | PREPARED-UNVERIFIED | P1 |
| 272 | Criar tokens de espaçamento. | PENDING | T1 |
| 273 | Criar tokens de tipografia. | PREPARED-UNVERIFIED | P1 |
| 274 | Garantir contraste acessível. | PREPARED-UNVERIFIED | P1 |
| 275 | Preservar identidade das demais páginas. | PREPARED-UNVERIFIED | P1 |
| 276 | Criar página principal impactante. | PREPARED-UNVERIFIED | P1 |
| 277 | Criar cabeçalho SMS Brasil. | PREPARED-UNVERIFIED | P1 |
| 278 | Destacar a bandeira brasileira. | PREPARED-UNVERIFIED | P1 |
| 279 | Exibir título Números SMS Brasil. | PREPARED-UNVERIFIED | P1 |
| 280 | Exibir subtítulo explicativo. | PREPARED-UNVERIFIED | P1 |
| 281 | Destacar preço de R$ 1,00. | PREPARED-UNVERIFIED | P1 |
| 282 | Criar banner principal premium. | PREPARED-UNVERIFIED | P1 |
| 283 | Adicionar ícone de smartphone. | PREPARED-UNVERIFIED | P1 |
| 284 | Adicionar ilustração abstrata de mensagens. | PREPARED-UNVERIFIED | P1 |
| 285 | Criar CTA Comprar SMS. | PREPARED-UNVERIFIED | P1 |
| 286 | Criar CTA Minhas Ativações. | PREPARED-UNVERIFIED | P1 |
| 287 | Exibir saldo da carteira no topo. | PREPARED-UNVERIFIED | P1 |
| 288 | Criar atalho para adicionar saldo. | PREPARED-UNVERIFIED | P1 |
| 289 | Exibir serviços disponíveis. | PREPARED-UNVERIFIED | P1 |
| 290 | Exibir seção de serviços populares. | PREPARED-UNVERIFIED | P1 |
| 291 | Criar área de pesquisa. | PREPARED-UNVERIFIED | P1 |
| 292 | Criar resumo Como Funciona. | PREPARED-UNVERIFIED | P1 |
| 293 | Criar indicadores de disponibilidade. | PREPARED-UNVERIFIED | P1 |
| 294 | Criar aviso de uso permitido. | PREPARED-UNVERIFIED | P1 |
| 295 | Criar área de dúvidas frequentes. | PREPARED-UNVERIFIED | P1 |
| 296 | Criar rodapé integrado. | PREPARED-UNVERIFIED | P1 |
| 297 | Eliminar conteúdo internacional. | PREPARED-UNVERIFIED | P1 |
| 298 | Não mostrar países estrangeiros. | PREPARED-UNVERIFIED | P1 |
| 299 | Manter foco comercial no Brasil. | PREPARED-UNVERIFIED | P1 |
| 300 | Otimizar a página para conversão. | PREPARED-UNVERIFIED | P1 |
| 301 | Criar hero com aparência de produto SaaS. | PREPARED-UNVERIFIED | P1 |
| 302 | Utilizar composição em duas colunas no desktop. | PREPARED-UNVERIFIED | P1 |
| 303 | Posicionar texto principal à esquerda. | PREPARED-UNVERIFIED | P1 |
| 304 | Posicionar visual do produto à direita. | PREPARED-UNVERIFIED | P1 |
| 305 | Criar mockup de smartphone. | PENDING | T1 |
| 306 | Mostrar mensagem ilustrativa no mockup. | PENDING | T1 |
| 307 | Identificar códigos ilustrativos como demonstração. | PENDING | T1 |
| 308 | Adicionar brilho suave ao mockup. | PENDING | T1 |
| 309 | Aplicar gradiente no fundo do banner. | PREPARED-UNVERIFIED | P1 |
| 310 | Criar elementos geométricos discretos. | PENDING | T1 |
| 311 | Adicionar selo Brasil. | PREPARED-UNVERIFIED | P1 |
| 312 | Adicionar selo Compra pelo Site. | PENDING | T1 |
| 313 | Adicionar selo Recebimento Online. | PENDING | T1 |
| 314 | Destacar preço em tamanho grande. | PREPARED-UNVERIFIED | P1 |
| 315 | Criar botão principal contrastante. | PREPARED-UNVERIFIED | P1 |
| 316 | Criar estado hover do botão. | PREPARED-UNVERIFIED | P1 |
| 317 | Criar estado pressionado do botão. | PREPARED-UNVERIFIED | P1 |
| 318 | Criar transição suave de entrada. | PENDING | T1 |
| 319 | Aplicar animação sutil ao mockup. | PENDING | T1 |
| 320 | Evitar animações excessivas. | PREPARED-UNVERIFIED | P1 |
| 321 | Garantir legibilidade do título. | PREPARED-UNVERIFIED | P1 |
| 322 | Ajustar hero para tablets. | PREPARED-UNVERIFIED | P1 |
| 323 | Ajustar hero para celulares. | PREPARED-UNVERIFIED | P1 |
| 324 | Evitar cortes em telas pequenas. | PREPARED-UNVERIFIED | P1 |
| 325 | Garantir carregamento rápido do banner. | PREPARED-UNVERIFIED | P1 |
| 326 | Criar grade moderna de serviços. | PREPARED-UNVERIFIED | P1 |
| 327 | Criar cards padronizados. | PREPARED-UNVERIFIED | P1 |
| 328 | Exibir ícone do serviço. | PREPARED-UNVERIFIED | P1 |
| 329 | Exibir nome do serviço. | VALIDATED-QA | V5 |
| 330 | Exibir bandeira do Brasil. | VALIDATED-QA | V5 |
| 331 | Exibir preço R$ 1,00. | VALIDATED-QA | V5 |
| 332 | Exibir disponibilidade real. | PREPARED-UNVERIFIED | P1 |
| 333 | Criar botão Comprar. | VALIDATED-QA | V5 |
| 334 | Destacar serviços favoritos. | VALIDATED-QA | V5 |
| 335 | Criar borda de destaque no hover. | PREPARED-UNVERIFIED | P1 |
| 336 | Criar animação discreta no hover. | PREPARED-UNVERIFIED | P1 |
| 337 | Criar estado de carregamento. | PREPARED-UNVERIFIED | P1 |
| 338 | Criar skeleton dos cards. | PREPARED-UNVERIFIED | P1 |
| 339 | Criar estado Sem disponibilidade. | VALIDATED-QA | V5 |
| 340 | Criar mensagem de erro amigável. | VALIDATED-QA | V5 |
| 341 | Criar busca visualmente destacada. | VALIDATED-QA | V5 |
| 342 | Criar botão Limpar busca. | VALIDATED-QA | V5 |
| 343 | Criar filtros compactos. | VALIDATED-QA | V5 |
| 344 | Criar organização por categorias. | VALIDATED-QA | V5 |
| 345 | Criar ordenação por popularidade. | VALIDATED-QA | V5 |
| 346 | Criar ordenação por nome. | VALIDATED-QA | V5 |
| 347 | Criar paginação ou carregamento progressivo. | VALIDATED-QA | V5 |
| 348 | Evitar cards excessivamente grandes. | PREPARED-UNVERIFIED | P1 |
| 349 | Manter alinhamento uniforme. | PREPARED-UNVERIFIED | P1 |
| 350 | Garantir navegação por teclado. | VALIDATED-QA | V5 |
| 351 | Criar modal premium de compra. | VALIDATED-QA | V5 |
| 352 | Exibir resumo do serviço. | VALIDATED-QA | V5 |
| 353 | Exibir país Brasil. | VALIDATED-QA | V5 |
| 354 | Exibir preço total. | VALIDATED-QA | V5 |
| 355 | Exibir saldo disponível. | PREPARED-UNVERIFIED | P1 |
| 356 | Exibir saldo após a compra. | BLOCKED-TECHNICAL | T1 |
| 357 | Criar botão Confirmar Compra. | VALIDATED-QA | V5 |
| 358 | Criar botão Cancelar. | VALIDATED-QA | V5 |
| 359 | Destacar ação principal. | PREPARED-UNVERIFIED | P1 |
| 360 | Desabilitar confirmação durante processamento. | PREPARED-UNVERIFIED | P1 |
| 361 | Criar indicador de processamento. | PREPARED-UNVERIFIED | P1 |
| 362 | Mostrar mensagem Solicitando Número. | BLOCKED-TECHNICAL | T1 |
| 363 | Mostrar estado de sucesso. | BLOCKED-TECHNICAL | T1 |
| 364 | Mostrar estado de falha. | PREPARED-UNVERIFIED | P1 |
| 365 | Criar mensagens sem termos técnicos desnecessários. | PREPARED-UNVERIFIED | P1 |
| 366 | Evitar múltiplos modais simultâneos. | PREPARED-UNVERIFIED | P1 |
| 367 | Impedir cliques duplicados. | PREPARED-UNVERIFIED | P1 |
| 368 | Criar transição para ativação. | BLOCKED-TECHNICAL | T1 |
| 369 | Exibir número após confirmação. | BLOCKED-TECHNICAL | T1 |
| 370 | Criar botão Copiar Número. | VALIDATED-QA | V5 |
| 371 | Criar confirmação visual de cópia. | VALIDATED-QA | V5 |
| 372 | Exibir instruções de utilização. | VALIDATED-QA | V5 |
| 373 | Criar opção Ver Minhas Ativações. | PREPARED-UNVERIFIED | P1 |
| 374 | Manter fluxo curto. | PREPARED-UNVERIFIED | P1 |
| 375 | Otimizar compra para poucos cliques. | PREPARED-UNVERIFIED | P1 |
| 376 | Criar tela exclusiva de ativação. | PREPARED-UNVERIFIED | P1 |
| 377 | Destacar número adquirido. | VALIDATED-QA | V5 |
| 378 | Utilizar fonte legível para telefone. | VALIDATED-QA | V5 |
| 379 | Criar botão Copiar Número. | VALIDATED-QA | V5 |
| 380 | Exibir serviço contratado. | PREPARED-UNVERIFIED | P1 |
| 381 | Exibir status atual. | VALIDATED-QA | V5 |
| 382 | Criar indicador Aguardando SMS. | VALIDATED-QA | V5 |
| 383 | Criar animação de espera discreta. | PENDING | T1 |
| 384 | Criar área de código recebido. | VALIDATED-QA | V5 |
| 385 | Exibir código em tamanho grande. | VALIDATED-QA | V5 |
| 386 | Separar visualmente caracteres do código. | VALIDATED-QA | V5 |
| 387 | Criar botão Copiar Código. | VALIDATED-QA | V5 |
| 388 | Criar estado Código Copiado. | VALIDATED-QA | V5 |
| 389 | Mostrar horário de recebimento. | VALIDATED-QA | V5 |
| 390 | Criar cronômetro quando houver prazo oficial. | BLOCKED-TECHNICAL | T1 |
| 391 | Mostrar progresso do tempo restante. | BLOCKED-TECHNICAL | T1 |
| 392 | Criar aviso próximo do vencimento. | BLOCKED-TECHNICAL | T1 |
| 393 | Criar estado Expirado. | VALIDATED-QA | V5 |
| 394 | Criar estado Cancelado. | VALIDATED-QA | V5 |
| 395 | Criar estado Finalizado. | VALIDATED-QA | V5 |
| 396 | Criar botão Atualizar Status. | PREPARED-UNVERIFIED | P1 |
| 397 | Criar botão Cancelar quando permitido. | BLOCKED-TECHNICAL | T1 |
| 398 | Mostrar instruções de cancelamento. | VALIDATED-QA | V5 |
| 399 | Exibir erros de forma clara. | VALIDATED-QA | V5 |
| 400 | Preservar informações ao atualizar a página. | BLOCKED-TECHNICAL | T1 |
| 401 | Criar dashboard de ativações. | VALIDATED-QA | V5 |
| 402 | Criar cabeçalho Minhas Ativações. | VALIDATED-QA | V5 |
| 403 | Exibir total de compras. | PREPARED-UNVERIFIED | P1 |
| 404 | Exibir ativações em andamento. | VALIDATED-QA | V5 |
| 405 | Exibir ativações concluídas. | VALIDATED-QA | V5 |
| 406 | Exibir ativações canceladas. | VALIDATED-QA | V5 |
| 407 | Criar abas por status. | VALIDATED-QA | V5 |
| 408 | Criar lista cronológica. | VALIDATED-QA | V5 |
| 409 | Criar cards compactos. | PREPARED-UNVERIFIED | P1 |
| 410 | Exibir serviço em cada card. | VALIDATED-QA | V5 |
| 411 | Exibir número em cada card. | VALIDATED-QA | V5 |
| 412 | Exibir data de compra. | VALIDATED-QA | V5 |
| 413 | Exibir status com indicador visual. | VALIDATED-QA | V5 |
| 414 | Exibir preço pago. | PREPARED-UNVERIFIED | P1 |
| 415 | Criar botão Ver Detalhes. | VALIDATED-QA | V5 |
| 416 | Criar botão Copiar Número. | VALIDATED-QA | V5 |
| 417 | Criar pesquisa por número. | VALIDATED-QA | V5 |
| 418 | Criar pesquisa por serviço. | VALIDATED-QA | V5 |
| 419 | Criar filtro por data. | VALIDATED-QA | V5 |
| 420 | Criar filtro por status. | VALIDATED-QA | V5 |
| 421 | Criar estado vazio ilustrado. | VALIDATED-QA | V5 |
| 422 | Criar CTA para primeira compra. | PREPARED-UNVERIFIED | P1 |
| 423 | Criar carregamento progressivo. | VALIDATED-QA | V5 |
| 424 | Adaptar listagem para celular. | PREPARED-UNVERIFIED | P1 |
| 425 | Manter navegação simples e rápida. | PREPARED-UNVERIFIED | P1 |
| 426 | Criar dashboard Admin SMS premium. | PREPARED-UNVERIFIED | P1 |
| 427 | Criar cabeçalho de administração. | PREPARED-UNVERIFIED | P1 |
| 428 | Criar cards de indicadores. | PREPARED-UNVERIFIED | P1 |
| 429 | Criar card de faturamento. | PREPARED-UNVERIFIED | P1 |
| 430 | Criar card de custo do fornecedor. | PREPARED-UNVERIFIED | P1 |
| 431 | Criar card de margem bruta. | PREPARED-UNVERIFIED | P1 |
| 432 | Criar card de ativações totais. | PREPARED-UNVERIFIED | P1 |
| 433 | Criar card de ativações pendentes. | PREPARED-UNVERIFIED | P1 |
| 434 | Criar card de saldo Grizzly. | PREPARED-UNVERIFIED | P1 |
| 435 | Criar gráfico de vendas diárias. | VALIDATED-QA | V6 |
| 436 | Criar gráfico de vendas mensais. | VALIDATED-QA | V6 |
| 437 | Criar gráfico por serviço. | VALIDATED-QA | V6 |
| 438 | Criar tabela de ativações. | PREPARED-UNVERIFIED | P1 |
| 439 | Criar pesquisa administrativa. | VALIDATED-QA | V5 |
| 440 | Criar filtros avançados. | VALIDATED-QA | V5 |
| 441 | Criar detalhes expansíveis. | PREPARED-UNVERIFIED | P1 |
| 442 | Criar painel de configurações. | VALIDATED-QA | V5 |
| 443 | Criar campo de preço público. | VALIDATED-QA | V5 |
| 444 | Criar campo de custo máximo. | VALIDATED-QA | V5 |
| 445 | Criar indicador de conexão API. | PREPARED-UNVERIFIED | P1 |
| 446 | Criar botão Testar Conexão. | PREPARED-UNVERIFIED | P1 |
| 447 | Criar alertas administrativos. | PREPARED-UNVERIFIED | P1 |
| 448 | Criar visualização de logs. | VALIDATED-QA | V5 |
| 449 | Criar exportação visual de relatórios. | VALIDATED-QA | V5 |
| 450 | Garantir consistência com o Admin existente. | PREPARED-UNVERIFIED | P1 |
| 451 | Implementar abordagem mobile-first. | PREPARED-UNVERIFIED | P1 |
| 452 | Ajustar layout para smartphones pequenos. | VALIDATED-QA | V7 |
| 453 | Ajustar layout para smartphones grandes. | VALIDATED-QA | V7 |
| 454 | Ajustar layout para tablets. | VALIDATED-QA | V7 |
| 455 | Ajustar layout para notebooks. | VALIDATED-QA | V7 |
| 456 | Ajustar layout para monitores grandes. | PREPARED-UNVERIFIED | P1 |
| 457 | Evitar rolagem horizontal. | VALIDATED-QA | V7 |
| 458 | Criar menu responsivo. | PREPARED-UNVERIFIED | P1 |
| 459 | Criar botões com área de toque confortável. | PREPARED-UNVERIFIED | P1 |
| 460 | Garantir fontes legíveis. | PREPARED-UNVERIFIED | P1 |
| 461 | Garantir contraste adequado. | PREPARED-UNVERIFIED | P1 |
| 462 | Criar estados de foco visíveis. | PREPARED-UNVERIFIED | P1 |
| 463 | Permitir navegação por teclado. | VALIDATED-QA | V5 |
| 464 | Criar labels acessíveis. | VALIDATED-QA | V5 |
| 465 | Criar mensagens acessíveis de erro. | VALIDATED-QA | V5 |
| 466 | Criar feedback acessível de sucesso. | VALIDATED-QA | V5 |
| 467 | Respeitar preferência por movimento reduzido. | PREPARED-UNVERIFIED | P1 |
| 468 | Evitar animações que prejudiquem leitura. | PREPARED-UNVERIFIED | P1 |
| 469 | Ajustar modais para celular. | VALIDATED-QA | V9 |
| 470 | Ajustar tabelas para celular. | PREPARED-UNVERIFIED | P1 |
| 471 | Ajustar cards para telas estreitas. | VALIDATED-QA | V7 |
| 472 | Preservar posição da navegação. | PREPARED-UNVERIFIED | P1 |
| 473 | Evitar elementos sobrepostos. | PREPARED-UNVERIFIED | P1 |
| 474 | Testar orientação vertical e horizontal. | BLOCKED-HUMAN | H2 |
| 475 | Validar experiência em navegadores modernos. | BLOCKED-HUMAN | H2 |
| 476 | Aplicar microinterações consistentes. | PREPARED-UNVERIFIED | P1 |
| 477 | Criar transições de 150 a 300 ms quando adequadas. | PREPARED-UNVERIFIED | P1 |
| 478 | Criar animação suave de entrada. | PENDING | T1 |
| 479 | Criar efeito hover nos cards. | PREPARED-UNVERIFIED | P1 |
| 480 | Criar feedback visual nos botões. | PREPARED-UNVERIFIED | P1 |
| 481 | Criar notificações toast elegantes. | PREPARED-UNVERIFIED | P1 |
| 482 | Criar skeletons consistentes. | PREPARED-UNVERIFIED | P1 |
| 483 | Criar estados vazios personalizados. | VALIDATED-QA | V5 |
| 484 | Criar estados de erro personalizados. | VALIDATED-QA | V5 |
| 485 | Criar estados de sucesso personalizados. | PREPARED-UNVERIFIED | P1 |
| 486 | Criar indicadores de progresso discretos. | PREPARED-UNVERIFIED | P1 |
| 487 | Otimizar imagens e ícones. | PREPARED-UNVERIFIED | P1 |
| 488 | Evitar dependências visuais desnecessárias. | PREPARED-UNVERIFIED | P1 |
| 489 | Evitar alterações no layout durante carregamento. | PREPARED-UNVERIFIED | T1 — histórico usa 3 esqueletos com mesma altura mínima das linhas (7,5rem) e role=status; 82 testes isolados ok; falta medição mobile autenticada |
| 490 | Garantir desempenho em conexões lentas. | PREPARED-UNVERIFIED | T1 — prefers-reduced-data desliga animações e imagem de capa; falta medição em rede limitada hospedada |
| 491 | Revisar alinhamentos e espaçamentos. | PREPARED-UNVERIFIED | P1 |
| 492 | Revisar hierarquia tipográfica. | PREPARED-UNVERIFIED | P1 |
| 493 | Revisar contraste e legibilidade. | VALIDATED-QA | V8 |
| 494 | Revisar todos os estados interativos. | PREPARED-UNVERIFIED | P1 |
| 495 | Revisar versão desktop. | BLOCKED-HUMAN | H2 |
| 496 | Revisar versão mobile. | BLOCKED-HUMAN | H2 |
| 497 | Comparar acabamento com plataformas SaaS premium. | PENDING | T1 |
| 498 | Corrigir inconsistências visuais encontradas. | VALIDATED-QA | V7 |
| 499 | Entregar relatório visual do resultado. | BLOCKED-HUMAN | H2 |
| 500 | Finalizar uma experiência SMS Brasil moderna, confiável, bonita e totalmente integrada à Franco Contingência. | BLOCKED-TECHNICAL | T1 |
