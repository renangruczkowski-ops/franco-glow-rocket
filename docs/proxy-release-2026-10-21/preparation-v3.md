# Preparação v3 — 21/out/2026

## Estado

Somente preparação. Nenhuma pausa ativada, segredo configurado, publicação, migração hospedada, pedido movimentado, cobrança ou compra real. PX-001016 não acessada; Financeiro fora do pacote. Leitura externa limitada a páginas públicas de revisão/documentação; todos os testes usam dependências fictícias e rede externa bloqueada.

## Evidência da revisão publicada

GET https://francocontingencia.com retornou 200. Metadado de implantação no HTML:

```html
<script defer src="/__l5e/events.b21a279f52bb8621.js"
 data-artifact-kind="dwl_content_hash"
 data-artifact-id="9dd770d1d0bfbe140918f4e856fe019ab7a320434b0b966e226d5870e150b283"
 data-commit-sha="3479ba2a297e855f578dd54177ebc7bad6a21809">
```

Token contextual omitido. Commit existe no repositório; seu marcador é `2026-10-21.carteira-asaas.cupons-receita.proxy-vencimento.v2`, também retornado pelo endpoint público `/api/public/version`. O código da referência antiga e6bc0f262ec6e40568a0dc8a37641b5c7b676bb8 e dessa revisão não apresenta diferenças (`git diff --stat <publicado> <referência-antiga>` vazio).

SHA256 do HTML sanitizado: e95990619b23e3729628d3703e3c8e29d253bb8ca3f34139bf60084a79c898a1.
SHA256 de `/assets/index-Z09pjkFV.js`: 7c02a168134fe2590483d4b7dda985efe10d56f431af45998970211365b75e0c.
SHA256 da resposta de versão: eb74839cf8ab39b45aa7699ea0efb0d95f1772a2b18561397f1d6fd64e7c2b47.

Isso é evidência pública vinculando domínio/artefato/revisão, mais forte que marcador manual. Não é reprodução independente do artefato nem prova criptográfica de todo código servidor. Não foi encontrado comando de histórico/rollback publicado na CLI; `build` é de preview. Reversão hospedada recuperável continua não certificada.

## Contrato Residencial — permanece bloqueado

O envio local contém `traffic_gb` e não `quantity`. https://proxybr.com.br/produtos/residencial descreve pacotes GB, mas não certifica contrato da API: número autoritativo de acessos, quota/consumo, credenciais, validade, renovação e estabilidade dos IDs. Não foi localizada documentação oficial suficiente; documentação de proxybrazil.com pertence a outro fornecedor e foi descartada.

Não inferir um acesso por pacote, quantidade pelos GB ou pelo tamanho da resposta. Fixture 5 GB continua rejeitada com quantity_unverified, sem entrega falsa. Precisa de documentação/declaração técnica do fornecedor com esses campos e exemplo de resposta. Alternativa depende de decisão do dono: excluir expressamente Residencial do alcance e conter especificamente sua compra futura, sem desligar qualquer plano agora. Renovação/strings isoladas também continuam não certificadas. A implantação integral permanece bloqueada.

## Barreira conectada ao código real, porém dormente

`withProxyAdmission` envolve gravação do pedido, geração/reuso PIX Asaas e Sicoob, débito de carteira e compra automática/administrativa. `adminResumeFulfillment` usa o mesmo autoFulfill protegido. Não muda preços, provedor, prazos ou regras de carteira. Flag `PROXY_ADMISSION_BARRIER_ENABLED` não foi cadastrada/ativada.

SQL candidato 002, fora das migrações executáveis: duas tabelas service_role-only, RLS, sem TRUNCATE; controle inicia disabled/unpaused. Admissão e fechamento serializam na linha de controle. Leases registram UUID, tipo, pedido quando disponível, geração, início e estado; credenciais nunca entram nelas. Triggers transacionais protegem criação de pedido, débito Proxy e início da tentativa no fornecedor também contra código antigo; demais módulos não são bloqueados. Não há botão público/cliente para ativar, fechar ou resolver leases.

### Como a futura pausa funciona

1. Somente após autorização: aplicar SQL dormente e publicar código de admissão, sem alterar operações antigas; comprovar todas as instâncias e versões. Implantar o módulo de proteção primeiro é pré-requisito: a flag sozinha não fecha janela de código antigo.
2. Autorizar separadamente ativação e fechamento do controle de Proxy. Pausa recusa novos pedidos, novo/reusado PIX, novo débito e nova tentativa de compra de Proxy; loja, BMs, SMS, recargas, consultas e avisos de pagamento continuam disponíveis. Não usar interruptor PIX global.
3. Operação admitida antes do fechamento pode concluir ou tornar-se incerta. Troca só com `proxy_admission_ready=true` e inventário de operações anteriores/instâncias coerente. Lease in_flight/uncertain, compra em andamento ou criação Asaas pendente impede troca. Nunca liberar por passar três minutos.
4. Avisos/polling Asaas e Sicoob ficam fora da admissão: relêem o provedor, conferem referência/valor e gravam confirmação nas funções existentes. Compra bloqueada retorna queued; pagamento permanece `payment_confirmed` e assinatura em provisionamento. Pagamentos tardios de PIX já emitido continuam sendo tratados; não há promessa de fila vazia.

### Retomada da fila

Após versão/grants compatíveis e reabertura autorizada, `resumeProxyQueue` lê no máximo 20 registros pagos por lote, sem QA; ignora UUID/tentativas anteriores e chama o autoFulfill real com admissão + claim transacional. Repetir lote não recompra. Novas confirmações chegam à mesma fila durável. Não há agendamento automático ativado nem execução desse helper em produção nesta preparação.

Pedidos com UUID e entrega incompleta vão somente para recuperação GET existente + commit íntegro; não entram em recompra. Sem UUID/resultado incerto: revisão manual, sem inventar acesso nem zerar tentativa. Leases incertas só podem ser resolvidas com evidência de consulta/status e auditoria administrativa autorizada; não há rotina de expiração automática. Falha de leitura, gravação ou resultado divergente preserva bloqueio. Entrega manual é final e não selecionada para a fila.

### Se a implantação falhar

- SQL falhou: não publicar código dependente nem ativar flag; verificar rollback da transação de migração. Nenhuma correção de dados está no SQL.
- Código falhou antes do fechamento: manter versão vigente; não afirmar que pausa é efetiva até conferir todas as instâncias.
- Falhou durante pausa já autorizada: manter apenas novas compras Proxy contidas; confirmar pagamentos anteriores e conservar fila, UUID, tentativas, credenciais e histórico. Informar dono imediatamente.
- Priorizar correção adiante. Reversão só para artefato previamente recuperável/compatível com SQL protetor e admissão; finalizador antigo irrestrito foi reprovado. Não desligar proteção/remover tabelas nem reiniciar tentativas para recuperar.
- Código antigo não rastreia todos PIX em andamento: triggers mitigam novas compras/pedidos/débitos, mas não certificam geração externa por instância antiga. Antes de qualquer troca, provar convergência/drenagem e conciliar criações prévias. Sem essa evidência, parar a execução; não prometer pausa segura hospedada.

## Evidências isoladas desta rodada

- **57/57** integração: 47 anteriores + 10 da barreira. Entradas reais PIX/carteira/Admin recusadas; confirmação de pagamento na pausa, retomada real em lotes sem recompra, operação anterior/erro/reinício e privilégios.
- **8/8** PostgreSQL nativo: 6 cenários em dois processos independentes (inclui SIGKILL) + 2 de barreira em duas conexões/admissão abandonada e claim antigo recusado. Novos casos de barreira não são testes entre hosts distribuídos.
- **8/8** painel real em jsdom/autenticação fictícia/RLS local.
- **59/59** regressões relacionadas. Build OK observado 19:45:14 UTC.

Não foram certificados checkout autenticado hospedado, geração PIX real, fornecedor Residencial real, ambiente distribuído, transporte hospedado ou rollback do host. Nenhuma compra real provocada. Rede bloqueada nos testes; leituras públicas da revisão/marketing foram investigação separada.

## Escopo operacional v3

Nove módulos: proxy-admission.server, proxy.functions, proxy-checkout.functions, proxy-checkout.server, proxy-fulfillment.functions, proxy-sync.functions, proxy-sync.server, asaas-proxy.server e sicoob.server. Nos dois últimos somente envolvimento de PIX Proxy; outros módulos financeiros e funções Sicoob de loja/carteira não foram modificados. Dois SQL candidatos (001 integridade/validade, 002 admissão), QA e documentação separados. Patch v3 e inventário contra revisão publicada em `preparation-v3.patch` / `candidate-diff-inventory.txt`.

**Bloqueios restantes:** contrato Residencial/renovação/strings, certificação da reversão hospedada e convergência da implantação inicial da barreira. Migração, ativação, pausa, retomada operacional e publicação aguardam autorização posterior, depois desses bloqueios.