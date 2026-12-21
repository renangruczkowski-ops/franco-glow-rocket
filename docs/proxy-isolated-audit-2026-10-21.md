# Auditoria isolada de entrega automática de Proxy — 21/10/2026

## Painel do cliente isolado — 21/10/2026, 18:45 UTC

**8/8 testes aprovados.** Página real de detalhe, componente real `ProxyAccess`, React Query e funções reais de leitura/revelação/recuperação; PostgreSQL 17.9 exclusivo `proxy_panel_isolated`, via socket local fixo. Migrações reais de assinaturas/eventos/credenciais e suas permissões/RLS carregadas; cada consulta de cliente roda em transação `SET LOCAL ROLE authenticated`, com `auth.uid()` lendo identidade fictícia local. O middleware de autenticação e o transporte RPC são substitutos de teste, não sessões reais do serviço de Auth.

| Cenário | Evidência |
|---|---|
| Entrega confirmada de dez IPv6 fictícios | Página mostra dez proxies, endereço do décimo e dados decifrados; senha oculta até ação explícita |
| Cinco de dez retornados | Página mostra nenhum acesso entregue, sem IP; UUID preservado |
| Atualizar status após parcial | Ação real consulta uma vez o UUID salvo; após commit surgem dez proxies; tentativa continua 1; nenhum cliente de compra é usado |
| Consulta em andamento / resposta ainda parcial | Zero credenciais enquanto aguarda; resposta parcial mantém `indeterminate`, sem exposição de IPs |
| Falha de trigger na sexta gravação | Zero linhas após rollback; página sem acessos, sem exposição das cinco anteriores |
| Cliente B tentando pedido A | Lista retorna somente B; detalhe A retorna null; revelar e recuperar A são negados; histórico A vazio; fornecedor não consultado |
| Cliente B no próprio pedido | Dez proxies B aparecem; nenhum IP/usuário A aparece |
| Sem identidade autenticada fictícia | Listar, revelar e recuperar recusados antes da leitura |
| Credencial movida entre pedidos | Decifragem AES-GCM/AAD falha; nenhuma resposta parcial é retornada |
| Leitura direta por `authenticated` | PostgreSQL recusa SELECT na tabela de credenciais com `permission denied` |

Execução: `bunx vitest run --config vitest.proxy-panel.config.ts --reporter=verbose`; 8 passed (8), 3,96 s. Log `/tmp/proxy-panel-test.log`; oito registros do DOM real em `/tmp/proxy-panel-evidence/`: entrega, parcial, recuperação concluída/em andamento/ainda parcial, rollback, bloqueio de terceiro e segundo dono. A base exclusiva deve existir no PostgreSQL local antes da execução; a suíte reinicializa somente seus schemas locais. Fetch/HTTP/HTTPS e sockets não locais bloqueados; zero tentativa externa observada nos oito casos. Não usa contas, tokens, chaves ou dados reais.

**Limites:** renderização/interações em jsdom, não navegador real nem validação visual com CSS; login, emissão/validação de JWT e transporte RPC publicados não exercitados. O isolamento RLS é real no PostgreSQL local com políticas das migrações, não certificação das políticas atuais hospedadas/PostgREST. Não certifica troca de contas sem remontagem da aplicação, permissões administrativas/MFA ou registros históricos anteriores à correção. O fornecedor é fictício; não houve teste de conectividade dos proxies. A proteção de exibição foi comprovada para entregas produzidas pelo finalizador transacional corrigido; não revalida todo payload legado no leitor. Nenhuma mudança no painel ou regras de produção, publicação, compra, cobrança ou consumo de saldo; PX-001016 e Financeiro não acessados. SQL de integridade continua somente preparado, dependente de autorização.

## Concorrência nativa isolada — 21/10/2026, 18:36 UTC

**6/6 cenários aprovados sobre PostgreSQL 17.9 nativo compartilhado, com duas instâncias em processos distintos.** Cada par usa barreira no banco e registra dois PIDs diferentes. Fornecedor e Asaas fictícios; fetch/HTTP/HTTPS e conexões TCP bloqueados nos workers; somente o socket local do PostgreSQL é permitido. As credenciais/API/configuração de produção não são herdadas pelos processos.

| Cenário | Evidência durável |
|---|---|
| Avisos distintos simultâneos | 1 compra fictícia, 1 tentativa, 10 credenciais, 1 evento de entrega |
| Mesmo aviso simultâneo | Mesmos totais; evento de pagamento duplicado rejeitado por unicidade |
| Falha na sexta gravação + duas recuperações | 0 credenciais e 0 entregas após rollback; UUID preservado; recuperação por GET termina com 10 credenciais e 1 entrega, ainda 1 compra |
| SIGKILL após salvar UUID + duas instâncias novas | Processo efetivamente morto pelo sistema; zero credenciais antes da recuperação; depois 10 credenciais, 1 compra e 1 entrega |
| Resposta perdida após commit + recuperação simultânea | Entrega já confirmada não é desfeita; 10 credenciais e 1 evento, sem recompra |
| Consulta incerta simultânea | Pagamento registrado uma vez; `indeterminate`, zero credenciais/entregas; 1 compra original |

O SQL preparado foi executado sem alterações de implementação no motor PostgreSQL nativo, com `fsync=on`, `synchronous_commit=on` e sem listener TCP. Uma exceção de trigger na sexta credencial desfez todas as gravações da chamada transacional, incluindo status/eventos. A suíte usa migrações reais de fulfillment/credenciais e tabelas auxiliares mínimas de teste.

Execução: `bunx vitest run --config vitest.proxy-native.config.ts --reporter=verbose`: 6 passed (6), 13,49 s. Logs: `/tmp/proxy-native/coordinator.log`, `/tmp/proxy-native/results/`, `/tmp/proxy-native/server.log`. O SIGKILL esperado é reconhecido pela mensagem explícita de sinal do runner, não por qualquer saída com erro.

**Limitações:** validado o motor PostgreSQL, não a instância hospedada do site: não houve aplicação do SQL, conexão com produção, teste de PostgREST/RLS completo, servidores publicados ou painel autenticado. As instâncias independentes estão na mesma máquina; não certifica rede distribuída, failover, desastre físico ou toda ordem possível de concorrência. O registro de pendência ainda faz escritas separadas; indisponibilidade total pode impedir salvar motivo, embora tentativa/UUID persistidos impeçam recompra. Sem UUID durável após aceitação pelo fornecedor, permanece análise manual. O commit serializa pelo bloqueio da linha, mas não usa token de geração da tentativa. Nada publicado; PX-001016 e Financeiro não acessados.

## Correção isolada concluída — 21/10/2026, execução às 18:25 UTC

**26/26 testes aprovados de verdade (11 originais corrigidos + 15 adicionais), nenhum `it.fails`; 59/59 regressões relacionadas aprovadas.** O resultado anterior abaixo é histórico.

### Correções

- A operação do fornecedor é vinculada duravelmente ao acompanhamento e à assinatura antes de validar/cifrar os proxies. Identificador divergente nunca sobrescreve o anterior.
- Só aceita a quantidade exata da configuração comprada, identificadores únicos, estado ativo e dados de conexão completos (endereço, porta válida, usuário e senha). Dados incompletos ou formato não comprovado ficam pendentes, sem inferência.
- A gravação de todos os dados cifrados, quantidade operacional, assinatura ativa, acompanhamento entregue e eventos ocorre numa única transação PostgreSQL. Falha em qualquer gravação desfaz a transação inteira.
- Zero proxies, quantidade parcial/excedente, dados inválidos e gravação não confirmada preservam pagamento e tentativa; registram estado `indeterminate` e motivo, sem conclusão falsa.
- Recuperação carrega o UUID persistido e consulta a operação existente. Não importa o cliente de compra. Sem UUID, consulta falha ou divergência: análise pendente, sem nova compra.
- Compra automática e administrativa verificam tentativa/UUID anteriores; a trava SQL preparada também exige zero tentativas e UUID ausente. Ação administrativa não pode contornar validação marcando entrega ou reautorizar uma tentativa existente.
- `manual_delivered` está excluído da recuperação e das compras; teste usa somente assinatura fictícia, nunca a PX-001016.

### Evidências concretas

| Situação | Resultado observado |
|---|---|
| Fluxo normal fictício de R$139 / dez IPv6 | 10 linhas AES-GCM vinculadas ao cliente/pedido; decifragem válida no vínculo correto, inválida em outro; `active` / `provisioned`; 1 tentativa |
| Zero, cinco ou onze proxies para compra de dez | `provisioning` / `indeterminate`; zero credenciais; UUID preservado; motivo de quantidade registrado; reenvio não recompra |
| Falha ao gravar / ao ativar assinatura | Pagamento preservado; sem status entregue; transação revertida |
| Falha na sexta gravação | As cinco gravações anteriores também desfeitas: zero linhas, sem falsa entrega |
| Reabertura do banco após a falha | Banco fechado e reaberto a partir de `dumpDataDir`; cliente novo consulta UUID salvo; 10 credenciais entregues; ainda 1 tentativa; recuperação repetida não duplica evento entregue |
| Consulta falha, UUID divergente ou resposta parcial | Continua pendente; UUID original intacto; nenhuma segunda compra |
| Falha de gravação do UUID / interrupção sem UUID | Tentativa persistida impede nova compra; permanece para análise, sem consulta inventada |
| Avisos duplicados/simultâneos | Uma compra fictícia e uma entrega |
| Entrega manual fictícia | Estado final intacto, sem chamadas ao fornecedor |

Execuções:

```text
bunx vitest run --config vitest.proxy-isolated.config.ts --reporter=verbose
Test Files 1 passed; Tests 26 passed (26); duração 50,78 s

bunx vitest run src/lib/proxy-fulfillment.test.ts src/lib/asaas-proxy.test.ts src/lib/proxybr.test.ts src/lib/proxy-expiry.test.ts
Test Files 4 passed; Tests 59 passed (59)
```

Logs locais: `/tmp/proxy-integrity-tests.log`, `/tmp/proxy-regressions.log`. Compilação automática: `build OK` às 18:25:12 UTC.

### Limites e condição para uso futuro

- **Nada publicado ou aplicado no banco hospedado.** As funções transacionais e a trava endurecida estão somente em `docs/proxy-delivery-integrity.staged.sql`, carregadas pelo teste isolado. Precisam de autorização e aplicação antes de publicar o código dependente; o ambiente publicado continua na versão anterior.
- Zero chamadas ao `fetch` externo em todos os 26 casos; alias obrigatório substitui o cliente hospedado; pagamentos e transporte do fornecedor são fictícios. Nenhuma cobrança, compra real ou saldo consumido.
- Validação ponta a ponta cobre a confirmação, trava, armazenamento e recuperação isolados, não a tela autenticada do cliente, permissões completas nem o fornecedor/pagamento real.
- Reabertura PGlite demonstra persistência após reinício local; não comprova concorrência distribuída ou desastre de armazenamento real. Banco totalmente indisponível pode impedir também gravar o motivo; a tentativa já persistida continua impedindo recompra.
- Se a execução parar depois de a compra ser aceita e antes de salvar o UUID, não existe identificação segura para recuperação automática: fica em análise, nunca recompra. Isso foi exercitado por estado persistido sem UUID.
- Compra administrativa compartilha o finalizador corrigido, mas seu fluxo autenticado não foi exercitado ponta a ponta nesta suíte.
- Família datacenter IPv6 com dez unidades foi validada; planos sem quantidade explícita (como residencial por GB), credenciais em outros formatos e sincronização de renovação/expiração não foram certificados. Dados não comprovados são bloqueados, não assumidos válidos.
- PX-001016 e Financeiro não foram acessados nem alterados; somas financeiras permanecem em rascunho.

## Resultado

O caminho normal foi exercitado com dez IPv6 fictícios e pagamento fictício de R$139: aviso HTTP → releitura Asaas simulada → confirmação PostgreSQL real → autorização e trava PostgreSQL real → resposta fictícia do fornecedor → gravação AES-GCM real → assinatura ativa. Não representa uma nova compra nem a recuperação da PX-001016.

**9 cenários aprovados e 2 falhas de integridade reproduzidas. Não equivale a aprovação integral da entrega em produção.**

| Cenário | Evidência observada | Resultado |
|---|---|---|
| Pagamento confirmado e fornecedor normal | HTTP 200; estado provisioned; assinatura active; 1 tentativa; 10 credenciais cifradas vinculadas ao dono; plan_slug proxy-ipv6, BR, HTTP, quantidade 10 | Aprovado |
| Mesmo aviso repetido | HTTP 200 com duplicate:true; 1 chamada ao fornecedor fictício | Aprovado |
| Novo aviso do mesmo pagamento | 1 tentativa total; nenhum novo pedido ao fornecedor fictício | Aprovado |
| Dois avisos simultâneos | Ambos HTTP 200; confirmação e compra únicas; 10 credenciais | Aprovado no processo local |
| Fornecedor HTTP 402 | Pagamento preservado; purchase_failed; provisioning_failed; zero credenciais; cliente notificado; reenvio não recompra | Aprovado |
| Fornecedor HTTP 503 | Pagamento preservado; indeterminate; zero credenciais; cliente notificado; reenvio não recompra | Aprovado |
| Timeout do fornecedor | indeterminate; apenas uma tentativa mesmo após reenvio | Aprovado |
| Valor recebido divergente | awaiting_payment; zero tentativas no fornecedor | Aprovado |
| Token do aviso inválido | HTTP 401; zero eventos gravados e zero chamadas de pagamento/fornecedor | Aprovado |
| Entrega manual fictícia | Estado final preservado; zero compras | Aprovado (incluído entre os nove testes, considerando duplicação em um único caso) |
| Fornecedor responde active, mas sem proxies | Código atual grava provisioned/active com zero credenciais | **Reprovado** |
| Falha ao gravar credenciais | Código atual ignora o erro retornado e grava provisioned/active com zero credenciais | **Reprovado** |

Os dois últimos casos usam `it.fails`: são defeitos demonstrados, não cenários aprovados. A saída `9 passed | 2 expected fail (11)` não deve ser apresentada como onze aprovações.

## Correção necessária, não aplicada nesta auditoria

- `src/lib/proxy-sync.server.ts`: verificar cada erro de gravação, inclusive atualização da assinatura; não contar como armazenada uma credencial cuja gravação falhou.
- `src/lib/proxy-checkout.server.ts`: não concluir a entrega apenas porque o fornecedor respondeu; validar quantidade, dados utilizáveis e persistência antes de concluir. Resposta vazia/incompleta deve ficar pendente de consulta, não entregue.
- Preservar o identificador real do pedido do fornecedor antes do armazenamento das credenciais, para permitir reconciliação somente por consulta sem comprar novamente após falha local.
- Cobrir também a compra administrativa e a sincronização, que reutilizam o mesmo armazenamento. Não modificar a PX-001016 nem repetir compras.

## Isolamento e reprodução

Comando: `bunx vitest run --config vitest.proxy-isolated.config.ts --reporter=verbose`.

Arquivos: `src/lib/proxy-payment-delivery.integration.test.ts`, `src/lib/proxy-isolated-client.fixture.ts`, `vitest.proxy-isolated.config.ts`.

O acesso ao banco hospedado é substituído por um alias obrigatório apontando para PostgreSQL em memória (PGlite). O transporte do fornecedor recebe respostas fictícias; o acesso de pagamento retorna objetos fictícios. O `fetch` global lança erro antes de qualquer conexão externa. A execução final confirma zero chamadas à rede real em todos os testes. Na preparação, uma importação simultânea escapou do mock inicial; o bloqueio global impediu a conexão, e o alias obrigatório eliminou essa fragilidade antes da execução final.

São executadas as funções SQL originais de confirmação e trava das migrações de 28/09 e 07/10, e a alteração de estado manual da migração 0036. A estrutura de assinatura e os demais campos usados pelo fluxo são fixtures mínimas, não uma cópia integral do banco hospedado.

## Limitações

- Não verifica cobrança ou pagamento real, saldo/custo atual, disponibilidade nem entrega real da ProxyBR.
- Não verifica o ambiente publicado, autenticação completa, políticas integrais de acesso ou exibição no painel via navegador. Comprova associação das credenciais ao dono e decifragem com vínculo ao pedido; não comprova acesso autenticado pela tela.
- Concorrência local usa um único processo/instância PGlite; não substitui disputa distribuída entre servidores reais.
- Apenas dez IPv6 datacenter com configuração fictícia foram usados no caminho principal; não certifica integralmente IPv4, ISP ou residencial.
- Respostas tardias, crash entre compra e persistência, armazenamento parcial, e fornecedor ativo com quantidade insuficiente precisam de cobertura adicional antes de uma aprovação integral.
- Nenhuma cobrança criada, compra real feita, saldo consumido, pedido de produção alterado ou publicação solicitada. PX-001016 e rascunhos das somas do Financeiro não foram acessados nem alterados.