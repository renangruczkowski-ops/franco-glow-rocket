# Sequência de implantação v5 — somente preparação (22/out/2026)

Nada publicado, aplicado no banco compartilhado ou movimentado. PX-001016 e Financeiro fora.

## Controle que vale também na versão publicada
Código publicado (3479ba2): compra automática e compra do Admin só chamam POST /orders depois de `proxy_fulfillment_claim` retornar `true`. Candidato `003_proxy_supplier_hold.sql` (NÃO aplicado) põe a decisão dentro dessa função — vale para versão publicada, nova e reversão, sem reimplantar.

Estados:
- Trava ligada: nenhuma compra; pagamento confirmado e pedido volta à fila (tentativa 0, motivo `supplier_hold`).
- Trava desligada: só pedidos CRIADOS depois da reabertura compram automaticamente. Pedidos anteriores (fila) seguem bloqueados (`queue_hold`).
- Liberação da fila: função separada; recusada com trava ligada; retorna quantos pedidos ficam elegíveis.

## Comprovação isolada (rede externa bloqueada)
- Integração 66/66: desligar a trava sem liberar a fila não compra por aviso repetido, versão publicada, código novo, botão do Admin ou retomada; pedido novo pago após a reabertura compra uma vez (aviso duplicado não repete); liberar fila → uma compra, repetição não recompra; compra em andamento contada e não reiniciada; liberar com trava ligada recusado.
- Concorrência PostgreSQL nativo (dois processos) 8/8 e painel 8/8 com 003 carregado; regressões 59/59.

## Autorizações distintas
A. Aplicar 003 (trava desligada) — sem efeito em compras.
B. Ligar trava — antes, inventário: em andamento precisa ser 0.
C. Publicar — conferir versão em leituras repetidas; falha → reverter com trava ligada.
D. Retomar NOVAS compras (desligar trava) — só pedidos criados depois disso.
E. Processar a fila — autorização própria, com lista: pedidos, plano, quantidade, valor pago, custo estimado no fornecedor, saldo do fornecedor e confirmação de nenhuma tentativa anterior.

## Renovação dentro da trava (22/out, v5.1)
Renovação (POST /orders/{uuid}/renew e /auto-renew) não passa por proxy_fulfillment_claim. Hoje NENHUM código chama renew/auto-renew (nem publicado nem candidato) — o botão do cliente está desabilitado. Ainda assim o caminho foi incluído na proteção: 003 ganhou proxy_supplier_hold_active() e o cliente de escritas (proxybr-orders.server.ts) consulta a trava antes de QUALQUER escrita no fornecedor. Função ausente (banco anterior a 003) = sem trava; qualquer outra falha na verificação bloqueia sem gasto.

## Aplicar a trava desligada não altera compras
003 aplica held=false e reopened_at NULL: a claim se comporta exatamente como hoje, pedidos antigos compram normalmente e não existe fila (liberação recusada com HOLD_STILL_ACTIVE). Comprovado em teste isolado. A fila só passa a existir depois que a trava é ligada e desligada (reabertura).

## Limites
- Pedido criado antes da reabertura e pago depois fica na fila (conservador) e exige E.
- Interruptor de ambiente PROXYBR_MUTATIONS_ENABLED: efeito em instâncias já rodando sem reimplantar não comprovado.
- Simulação do Admin em produção não executada (verificação de permissão pode gravar evento de segurança).
