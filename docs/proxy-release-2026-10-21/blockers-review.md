# Bloqueios — revisão isolada 21/out/2026

> Atualização v3: investigação pública obteve metadados com revisão/artefato; barreira agora conectada ao código, dormente e testada isoladamente (57/57 + 8/8 + 8/8 + 59/59). Contrato Residencial segue não confirmado. Este documento abaixo preserva a rodada anterior; situação atual e procedimentos em preparation-v3.md.

Nenhuma conexão externa nesta rodada, publicação, aplicação hospedada ou pedido real. PX-001016 e Financeiro excluídos.

## Revisão publicada — não comprovada

O marcador registrado na rodada anterior não contém vínculo com SHA/artefato. O baseline e6bc0f262ec6e40568a0dc8a37641b5c7b676bb8 existe, mas é candidato. HEAD/origin/main e nomes de commits não comprovam implantação ou regra comercial. Falta registro que vincule domínio, revisão imutável e artefato. Não houve nova consulta ao site.

Necessário: registro/artefato da implantação ou autorização futura para investigação externa somente leitura. Marcador manual não será tratado como prova do commit.

## Residencial — não presumir quantidade

buildOrderBody (proxybr-orders.ts) envia traffic_gb, não quantity. Finalizador e SQL exigem config.quantity. Teste de 5 GB mantém quantity_unverified, zero credenciais e nenhuma recompra. Não existe contrato local para número de acessos, quota, validade/renovação. Não inferir quantidade por GB ou pelo tamanho da resposta.

Confirmação necessária COM evidência do fornecedor: origem autoritativa e número dos acessos, quota, dados de conexão e validade. Só então definir contrato de entrega Residencial ou excluir explicitamente esse plano do alcance da publicação; nenhum plano foi desligado agora.

## Validade — corrigida e testada localmente

syncSupplierLifecycle separa status de entrega: só provisioned usa proxy_lifecycle_sync, transação de status/datas/histórico; sem alteração de credenciais, quantidade operacional, fulfillment, tentativa ou pagamento. Mapeamento existente preservado: active, pending_renewal→renewal_window, expired, cancelled. Desconhecido, UUID divergente, datas invertidas/infinito e falha de histórico rejeitam atualização. Datas nulas preservam anteriores. manual_delivered não consulta. Entrega pendente segue validação integral, nunca é concluída por status.

RPC candidata service_role-only, SECURITY DEFINER/search_path fixo, não aplicada. Não altera remoção/retenção de acessos ou compra de renovação. Renovação parcial/substituição de IDs não certificadas. Alterações dessas regras exigem confirmação.

## Reversão — irrestrita reprovada

Fixtures dos dois módulos anteriores são cópias exatas do baseline candidato. Com compras contidas e SQL protetor, pagamento/UUID pendentes ficaram preservados; correção adiante recuperou dez acessos por GET, uma tentativa, sem recompra.

Finalizador anterior irrestrito **REPROVADO**: com falha de gravação devolveu stored=10/status=active e zero credenciais. O teste passa por reproduzir o defeito, não por aprovar rollback. Não voltar à versão antiga irrestrita nem remover SQL protetor. Artefato hospedado e reversão de implantação real não certificados.

## Janela — modelo testado, implementação operacional pendente

Webhook real com dependências locais: gate de compra false mantém confirmação, payment_confirmed e fila sem compra; reabertura fictícia entregou uma vez. A flag sozinha NÃO impede pagamentos.

Modelo somente de teste em PostgreSQL: admissão/lease antes do trabalho, fechamento impede novas admissões, in_flight/uncertain impede troca, resolução permite prosseguir; confirmação segue disponível. Não está conectado ao checkout, PIX, carteira ou workers, não comprova contenção distribuída implementada. Esperar três minutos não substitui drenagem: PIX emitido ou criação ambígua pode confirmar depois.

Exige autorização/implementação futura de barreira específica de Proxy abrangendo criação de pedido, geração/reuso PIX, débito de carteira e compras automáticas/administrativas; rastrear admissões anteriores e manter avisos/consulta de pagamentos. Considerar cobranças emitidas, criação incerta, fornecedor in_flight e fila paga. Nunca resetar tentativa/UUID ou resolver incerteza pelo tempo. Controle PIX global afetaria outros módulos e não foi usado.

Decisão necessária: janela com novas admissões Proxy suspensas e pagamentos anteriores preservados, aceitando fila temporária, ou drenagem integral antes da troca. Duração não estimada sem evidência real. Nenhuma interrupção ocorreu.

## Evidências e limites

47/47 integração (14 adicionais), 6/6 concorrência PostgreSQL nativo, 8/8 painel, 59/59 regressões. Build OK observado 19:21:52 UTC. Comandos em test-results.txt. Todas as dependências de pagamento/fornecedor fictícias; rede externa bloqueada.

Lifecycle/rollback testados em PostgreSQL local com adaptador, não transporte hospedado; janela é modelo, não controle de checkout implementado; baseline candidato não é artefato publicado. Sem fornecedor/renovação real ou cobrança. Execução continua bloqueada por evidências, contrato Residencial, renovação e controle operacional de janela/reversão.