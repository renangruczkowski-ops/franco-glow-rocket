# Preparação v4 — somente preparação (22/out/2026)

Nada publicado, pausado, aplicado no banco compartilhado ou movimentado nesta rodada. PX-001016 e Financeiro fora do escopo.

## Decisão registrada: recompra bloqueada
- Pedido com tentativa anterior ou identificador do fornecedor nunca volta a comprar (trava `proxy_fulfillment_claim`: `attempt_count=0` e `supplier_order_uuid IS NULL`).
- Tratamento manual: consultar a operação existente (GET por UUID salvo) → commit íntegro, ou entrega manual registrada. Pagamento, UUID, tentativas e histórico preservados.
- Nova compra para esses pedidos: só com análise e autorização específica do dono, por pedido. Não existe botão para isso.

## Residencial por GB e renovação — LIMITE (não comprovado)
Fontes consultadas: página pública https://proxybr.com.br/produtos/residencial (pacote em GB, geografia configurada no painel após contratar, endpoint rotativo/sticky) e código local (`buildOrderBody` envia `traffic_gb`, sem `quantity`). Não há documentação pública da API do fornecedor descrevendo, para Residencial: número de acessos devolvidos, consumo/quota, formato da credencial, validade, renovação ou estabilidade dos IDs. Não inferir nada disso.

Contingência proposta para esta publicação: Residencial fica FORA da entrega automática. Hoje o finalizador já recusa (`quantity_unverified`, zero credenciais, sem recompra), então um pagamento Residencial ficaria pendente sem entrega automática. Antes de publicar, decidir: (a) manter Residencial vendável com entrega manual explícita e aviso ao cliente, ou (b) deixar Residencial indisponível para compra até o contrato. Requisito para liberar: documento/declaração técnica do fornecedor + exemplo de resposta real.

Renovação: não certificada para nenhum plano. Ciclo de vida (status/validade) já separado e não toca credenciais. Renovação parcial ou troca de IDs: sem contrato; nenhuma compra de renovação automática nesta publicação.

## Verificar a implantação no ambiente hospedado (sem compra/cobrança)
1. Antes: registrar `/api/public/version` atual e commit publicado; capturar definições e permissões das funções Proxy (somente leitura).
2. Subir o identificador de versão no código candidato (ex.: `...proxy-integridade.v4`).
3. Depois: `/api/public/version` deve retornar o novo identificador em leituras repetidas (várias instâncias); antes disso, considerar a versão antiga ainda ativa.
4. Pré-verificação das funções: endpoint/fluxo Admin somente leitura que executa `checkDeliveryFunctions` e mostra ok/motivo — sem pedido real.
5. Admin → simulação de compra (dry-run) de um pedido fictício: mostra corpo, bloqueios e `would_send`, sem chamar o fornecedor.
6. Conferir PX-001016 `manual_delivered` e contagem de estados de entrega igual à anterior.
Limite: convergência de todas as instâncias só é observável por amostragem do identificador.

## Reversão compatível no ambiente hospedado
- Banco: as funções de integridade já aplicadas são compatíveis com o código hoje publicado (lido em 22/out); NÃO remover. Nenhuma reversão SQL destrutiva.
- Preferência: correção adiante.
- Se necessário voltar o código: republicar a versão anterior pelo histórico de versões do projeto. Ela grava do jeito antigo (risco de entrega falsa já reprovado) — por isso, antes de reverter, desligar compra no fornecedor (`PROXYBR_MUTATIONS_ENABLED`) para que pagamentos fiquem na fila sem compra; depois recuperar pela consulta GET do UUID salvo.
- Limite: restauração hospedada não foi ensaiada; só a local.

## Alcance da pausa
- Bloqueia apenas: novos pedidos Proxy, novo/reuso de PIX Proxy, débito de carteira para Proxy, novas tentativas de compra no fornecedor.
- Continua: loja, BMs, SMS, recargas de carteira, consultas, avisos e consultas de pagamento.
- Pré-requisito: código de admissão publicado e convergido antes de ligar (a flag sozinha não fecha código antigo).

## Pagamentos em andamento
- Avisos Asaas/Sicoob continuam processados: relê o provedor, confere referência e valor, grava `payment_confirmed`.
- Compra bloqueada → pedido fica na fila durável (`payment_confirmed`, assinatura em provisionamento), cliente notificado como "em preparação".
- PIX já emitido pago depois do prazo continua tratado; vencimento de 3 min segue cancelando apenas os não pagos.
- Operações iniciadas antes da pausa: concluem ou viram pendência; nunca reiniciadas.

## Critérios para retomar novas compras
1. Versão nova confirmada em leituras repetidas e pré-verificação das funções ok.
2. Nenhuma operação em andamento ou incerta; pendências com UUID tratadas por consulta.
3. Dry-run de pedido fictício sem bloqueio inesperado.
4. Autorização do dono para reabrir; fila retomada em lotes de até 20, só pedidos sem tentativa anterior.
5. Primeira compra real (1 IPv6) apenas com autorização específica.
Falha em qualquer critério: manter pausa, preservar fila, informar o dono.
