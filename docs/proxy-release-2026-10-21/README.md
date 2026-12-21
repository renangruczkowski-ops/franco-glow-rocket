# Pacote candidato — entrega de Proxy, 21/10/2026

> Preparação v3: consultar `preparation-v3.md`, `preparation-v3.patch` e manifesto atualizado. Abaixo permanece o escopo/evidência histórica v2; v3 acrescenta admissão durável dormente, nove módulos e SQL 002 não aplicado. Residencial e reversão hospedada continuam bloqueios.

**Preparado, mas bloqueado para execução.** Nenhuma publicação, aplicação hospedada, contenção, cobrança, compra ou alteração de pedido. PX-001016 e Financeiro não acessados. A preparação não é autorização de publicação.

## Referência publicada e inventário

GET público de `https://francocontingencia.com/api/public/version` em 21/out retornou `2026-10-21.carteira-asaas.cupons-receita.proxy-vencimento.v2`, PIX e carteira Asaas e corte de vencimento `2026-10-21T17:45:00Z`.

O commit local `e6bc0f262ec6e40568a0dc8a37641b5c7b676bb8` contém esse marcador e é a **referência candidata**, não a revisão comprovadamente implantada: marcador manual e conteúdo de endpoint não vinculam o artefato ao commit. `origin/main` apontava para uma revisão posterior de preparação, não prova de publicação. Não há registro de implantação acessível nesta investigação que feche esse vínculo. O inventário em `candidate-diff-inventory.txt` é contra a referência candidata; não afirmar inventário exato da implantação.

Contra essa referência, os únicos quatro módulos de produção diferentes são:

1. `src/lib/proxy-checkout.server.ts`: trava por tentativa/UUID; só retorna entregue após finalizador; falha não sobrescreve pendência.
2. `src/lib/proxy-fulfillment.functions.ts`: execução administrativa usa finalizador; impede reautorizar tentativa anterior e marcar entregue sem dados. Inclui substituição equivalente de acesso de erro QA sem non-null assertion, sem mudança financeira.
3. `src/lib/proxy-sync.functions.ts`: distingue validade já entregue de recuperação, pelo UUID do acompanhamento e GET.
4. `src/lib/proxy-sync.server.ts`: valida dados/quantidade, preserva UUID, commit conjunto, recuperação sem compra e validade separada.

`integrity-only.patch` contém **somente** esses quatro módulos, comparados à referência candidata. Nenhuma página, componente visual, Financeiro, gateway, fornecedor/preço, Sicoob ou rotina de vencimento é alterado pelo patch. Ele não é um deploy independente: depende do projeto-base correto. Testes/fixtures/configurações, instruções, roadmap e relatório são material de QA/documentação, separado do patch operacional. Nenhum arquivo de migração financeira integra este pacote. Não foi criado checkout alternativo nem alterado estado Git.

## Migração versionada candidata

`001_proxy_delivery_integrity.sql`, revisão candidata v2, é uma cópia versionada do SQL testado, com cabeçalho de preparação. **Não registrada no journal nem colocada nas migrações executáveis**, para evitar aplicação incidental. Aplicação futura pelo mecanismo gerenciado, só após autorização; numeração final gerada nesse momento.

- Substitui `proxy_fulfillment_claim(uuid)` com trava de zero tentativas/UUID ausente.
- Cria/substitui `proxy_delivery_remember(uuid,text)` e `proxy_delivery_commit(uuid,text,jsonb,text,timestamptz,timestamptz)`.
- Acrescenta `proxy_lifecycle_sync(uuid,text,text,timestamptz,timestamptz)`: status/datas/histórico conjuntos, sem alterar acessos, quantidade ou fulfillment.
- Revoga EXECUTE de PUBLIC, anon e authenticated; concede somente a service_role. Funções SECURITY DEFINER, tabelas explicitamente em public, search_path fixo.
- Não cria tabelas, não concede TRUNCATE, não altera políticas de leitura nem contém execução das funções. As escritas estão nos corpos e só ocorrem em chamadas futuras.
- Corrigidos no SQL isolado dois casos de NULL: UUID nulo e array de credenciais nulo são rejeitados explicitamente. Nenhum dado de produção foi reparado.
- Depende de tabelas e campos de fulfillment/assinatura/credenciais/eventos já existentes; conferir estrutura, privilégios e definições atuais por leitura antes da execução. Não há prova hospedada dessas dependências nesta preparação.

## Compatibilidade e resultados

| Caminho | Resultado isolado | Liberação |
|---|---|---|
| IPv4 / datacenter | Uma unidade com endereço IPv4 e HTTP; commit e consulta sem recompra | Compatível com fixture estruturada; fornecedor real não certificado |
| IPv6 / datacenter | Dez unidades originais; adicional somente campo ipv6 e porta SOCKS5 | Compatível com fixture estruturada |
| ISP | Uma unidade, country_id/period_id, host e porta | Compatível com fixture estruturada |
| Residencial / GB | config com traffic_gb=5 não tem quantidade; permanece indeterminate, zero credenciais, sem recompra | **Bloqueado**: GB não é quantidade de endpoints. Não inventar regra “um proxy por pacote” |
| Resposta só proxy_string | Parser aceita; finalizador exige campos estruturados | Não certificado; obter contrato ou implementar parser validado isoladamente antes de habilitar esse formato |
| Sync de expirado/cancelado/pending_renewal | Separado da entrega; transação de status/datas/histórico preserva acessos e tentativa | Aprovado isoladamente; depende de RPC candidata, não aplicada |
| Renovação | Métodos gated existem, sem chamada de retorno ao finalizador encontrada | Não certificada; não enfraquecer quantidade para aceitar renovação parcial |

**47/47** integração isolada (33 anteriores + 14 de validade, reversão e janela); **6/6** concorrência em dois processos PostgreSQL; **8/8** painel; **59/59** regressões. Testes de rejeição demonstram bloqueio seguro, não entrega Residencial aprovada; teste do rollback antigo reproduz o defeito, não aprova reversão irrestrita. Build OK observado 19:21:52 UTC.

Resultados em `test-results.txt`; relatório anterior em `../proxy-isolated-audit-2026-10-21.md`. Bloqueio externo permanece nos testes; só socket PostgreSQL local nas suítes nativas. Autenticação real, PostgREST hospedado, navegador, fornecedor real e compra financeira continuam não certificados.

## Bloqueios antes de pedir execução

1. Comprovar a revisão/artefato publicado e reconciliar inventário completo; patch candidato não basta para afirmar ausência de mudanças estranhas.
2. Definir contrato residencial de acessos versus GB, sem inventar quantidade; falta evidência contratual local suficiente. Não alterar config, preço ou habilitação em produção para contornar.
3. Separação de validade corrigida isoladamente; renovação parcial/substituição de IDs continua sem contrato/cobertura. Não afirmar compatibilidade integral de renovação.
4. Capturar definições/permissões atuais e confirmar mecanismo de reversão e sua compatibilidade; material disponível não prova restauração hospedada.

## Interrupção eventualmente necessária

Nenhuma interrupção ocorreu. A trava existente `PROXYBR_MUTATIONS_ENABLED` impede POST de compra, **mas não bloqueia checkout nem pagamento**: clientes podem pagar e ficar na fila enquanto desligada. Também afeta compra administrativa. Portanto não é suficiente prometer janela sem novos pedidos pagos. Antes de executar, definir e autorizar contenção temporária do checkout de Proxy e drenagem das compras em andamento, sem desligar confirmação de pagamentos. Não há controle específico dessa janela comprovado neste pacote, nem duração garantida. Sem estratégia segura validada, não executar a troca de versão.

## Reversão

Procedimento em `rollback.md`; não inclui rollback SQL destrutivo pronto, pois faltam definições hospedadas e versão de aplicação comprovada. Manifesto com SHA-256 identifica quatro módulos, SQL e patch; não é identificador do backend publicado.

Atualização da rodada 19:19 UTC: evidências, decisões e limites em `blockers-review.md`. Modelo de barreira testado não é controle operacional implementado; reversão irrestrita ao finalizador antigo reprovada. Nenhuma conexão externa nesta rodada.