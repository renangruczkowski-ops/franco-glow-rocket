# Mail.tm — proposta mínima para teste real Admin

**Situação:** proposta somente. Nada aplicado, nenhum Secret criado, nenhuma chamada ao Mail.tm, nenhuma publicação. Demonstração e Temp Mail permanecem como estão. Testes simulados anteriores não foram repetidos.

**Atualização após aprovação do plano:** preparação executada, sem ativação. Migração `drizzle/migrations/0047_temp_email_admin_secure_storage.sql` aplicada ao banco compartilhado; linha de controle e job local criados separadamente, pois o recurso de migração gerencia sua própria transação e aceita somente estrutura. Chave exclusiva gerada em Secrets. Adaptador cifrado, vínculo Admin, limite conjunto e recuperação pela mesma conta preparados. Seis testes novos de armazenamento passaram em banco isolado; os testes anteriores do transporte não foram repetidos. Leitura real confirmou RLS e ausência de acesso anon/authenticated nas duas tabelas. Navegador com Admin autenticado confirmou recebimento indisponível. Sem seletor de fornecedor, sem chamadas reais, sem publicação. A limpeza local faz 288 verificações/dia e pode consumir créditos Cloud mesmo sem caixas. O texto abaixo preserva a proposta originalmente revisada; o SQL proposto permanece como histórico, não como arquivo para reaplicar.

## Recursos propostos

**Retomada autorizada em 27/out/2026:** a janela de 100ms não comportava a latência da resposta do banco. Após revisão e aprovação do plano, foi aplicada `0048_mail_tm_permit_latency_margin.sql`: oito reservas por cinco segundos, despacho único em até quatro segundos desde antes do RPC e verificação síncrona imediatamente antes do transporte. Não foram criadas tabelas ou rotinas adicionais; permissões do navegador seguem fechadas. Vinte e cinco testes pertinentes passaram. Pela sessão real Admin, domínios, criação de conta, token e listagem funcionaram; endereço exibido e restaurado na loja. Caixa vazia na conferência: recebimento e abertura continuam pendentes da mensagem enviada pela proprietária. Nenhuma publicação ou envio em nome dela. Os valores antigos abaixo são histórico da proposta original; prevalece a margem aprovada nesta retomada. Reversão exige primeiro restaurar o prazo antigo do servidor e aguardar operações antes de reduzir a janela do banco.

Usar o Lovable Cloud já disponível, sem novo serviço contratado:

1. `public.temp_email_mailboxes`: uma caixa por Admin, credenciais cifradas, prazo de validade e trava de operação.
2. `public.temp_email_mail_tm_gate`: uma única linha coordenando todas as consultas Mail.tm deste projeto.
3. Cinco funções exclusivas do servidor: conceder consulta, registrar pausa após 429, travar caixa, liberar trava e limpar registros vencidos.
4. Um agendamento local a cada cinco minutos, apenas para limpeza; não chama fornecedor.
5. Um Secret novo, `TEMP_EMAIL_CREDENTIALS_KEY_V1`, gerado com o recurso seguro da plataforma somente após aprovação. Não reutilizar chave do Proxy. O seletor existente `TEMP_EMAIL_PROVIDER` permanece inalterado nesta etapa.

Leitura do banco confirmou `pg_cron` e `pgcrypto` já disponíveis, e ausência das duas tabelas propostas. Não foram lidas credenciais ou mensagens.

## Vínculo e autorização

O responsável é `context.userId`, da sessão validada pelo servidor; nunca um ID enviado pela tela. Uma chave única impede duas caixas locais do mesmo Admin. Outros Admins não podem abrir a caixa: toda leitura/alteração deve filtrar o proprietário autenticado. A trava adicional evita dois cliques ou instâncias gerarem/substituírem a mesma caixa simultaneamente.

A autorização existente é `dashboard:read`, que pode incluir outros cargos. Antes do teste real, manter essa verificação e acrescentar papel explícito `admin` ou `super_admin`, conta ativa e controles MFA já existentes. A trava no banco reforça papel e conta ativa; o servidor confere isso em TODAS as operações, não apenas ao gerar.

Nenhum novo perfil ou papel será criado; owner_id é UUID sem nova ligação a auth.users. O banco não dará SELECT/INSERT/UPDATE/DELETE ao navegador, nem mesmo para Admin: sem concessões anon/authenticated e sem políticas de leitura direta. Acesso privilegiado só no servidor após validação da identidade e do dono.

## Senhas e tokens

Cifrar o pacote inteiro `{id,address,password,token}` com AES-256-GCM antes de gravar. IV aleatório por gravação; dados autenticados adicionais `mail-tm:v1:<owner_id>:<session_id>` impedem reutilizar o pacote em outra caixa. Versão da chave gravada, chave somente em Secrets, lida dentro da operação no servidor. Reaproveitar a abordagem criptográfica existente, não sua chave ou tabela.

Senha/token ficam em texto legível apenas na memória temporária do servidor e no envio HTTPS ao Mail.tm. Nunca retornar ao navegador, cookies, armazenamento local, erros ou logs; nem registrar ciphertext, cabeçalhos de autorização, corpos de requisição ou conteúdo das mensagens. Revisar também instrumentação de transporte na futura implementação. Auditoria, se usada, só ator, operação, identificador interno e resultado genérico.

Ao navegador: endereço, prazo, mensagens solicitadas e resultados seguros. Mensagens continuam texto escapado, sem executar HTML ou carregar imagens remotas.

Quem administra Secrets e infraestrutura continua sendo uma fronteira privilegiada: cifragem protege um vazamento isolado do banco, não um invasor que também obtenha a chave do servidor. Backups podem conservar versões cifradas antigas conforme a retenção da plataforma.

## Expiração e exclusão — valores propostos, não ativados

- Uma caixa por Admin; duração fixa de **1 hora desde a criação**, sem renovação por leitura.
- No vencimento, negar leitura e parar atualização imediatamente, mesmo antes da limpeza.
- Encerrar ou gerar outra: primeiro excluir a conta no Mail.tm; só após sucesso/404 remover a sessão local. Gerar outra não deve apagar credenciais de uma exclusão ainda pendente.
- Falha de exclusão: `cleanup_pending`; manter pacote cifrado somente para nova tentativa explícita do Admin, não para ler mensagens.
- Apagar pacote local no máximo em **24 horas + até 5 minutos** desde a criação. O agendamento não realiza exclusão remota. Também limpa sessões sem perfil existente.
- **Limitação explícita:** expirar/apagar localmente não prova exclusão no Mail.tm. Sem retorno positivo do fornecedor, sua retenção permanece fora do controle da loja. Não prometer prazo remoto nem dizer que foi apagado lá. Se for obrigatório excluir remotamente mesmo sem Admin presente, será uma etapa adicional, com processamento de limpeza autorizado; não consta deste mínimo.
- Mensagens não serão copiadas para o banco local. Sem tabela de mensagens, anexos ou histórico de conteúdo.

Travas duram 120 segundos; a futura operação aborta antes (90 segundos). Trava abandonada gera `indeterminate`, não uma recompra/recriação automática. Reconciliação somente Admin, por consulta do endereço existente. Persistir endereço e senha cifrados **antes** do POST de criação, depois atualizar ID e token: se a resposta se perder, preservar material para recuperar a mesma conta. Isso exige ajuste pequeno no conector atual, cuja gravação hoje ocorre apenas depois do token. Não inventar operações não documentadas.

## Controle entre instâncias

Todas as requisições — domínios, criar conta, token, cada página, abrir e excluir — passam pela mesma linha com trava transacional. Máximo **8 permissões na janela móvel conservadora de 1,1 segundo**, sem orçamento separado por Admin ou ambiente. Despachar logo após a permissão (até 100ms); permissão envelhecida deve ser descartada e solicitada novamente, sem devolução do orçamento anterior. Banco indisponível: não chamar Mail.tm. Sem fila infinita ou repetição automática de criação.

429 ativa pausa compartilhada usando Retry-After (60 segundos se ausente); todas as instâncias respeitam a pausa. Manter o intervalo/backoff já existente da tela.

Isso coordena as chamadas **deste projeto**, inclusive preview/publicado. Não controla outros aplicativos que possam compartilhar um IP de saída com a infraestrutura. O 429 do fornecedor continua sendo tratado; não prometer ausência absoluta de limitação externa.

## Impacto e reversão

Prévia e site publicado compartilham o banco: após aprovação, os dois verão esses novos objetos, embora o recebimento continue desativado até autorização específica. Migração somente aditiva: duas tabelas novas, cinco funções novas, uma linha de controle e um job novo. Nenhuma alteração em pedidos, pagamentos, carteira, entrega, dados de Proxy, tabelas de usuários, permissões existentes ou agendamentos atuais.

Carga: uma pequena transação por requisição externa e uma limpeza local a cada cinco minutos. O bloqueio é exclusivo da linha Mail.tm, não de tabelas comerciais.

Para desfazer: desativar seletor Mail.tm; aguardar operações terminarem; excluir contas externas com confirmação enquanto a chave existe; retirar o agendamento pelo nome; apagar somente registros e objetos novos, sem CASCADE; remover a chave específica por último. Se houver falha remota, informar a conta pendente antes de perder suas credenciais. Uma eventual migração de remoção exigirá autorização e pode depender das permissões de mudanças incompatíveis da plataforma. Alternativa segura: manter tabelas novas vazias e sem uso. Backups não são apagados por esse procedimento.

## Custos

Mail.tm é gratuito na modalidade pública documentada; este teste não contrata plano, não usa carteira e não gera cobrança de e-mail. Sem Redis, domínio, Worker separado ou outra assinatura. Usa armazenamento, processamento e requisições do Lovable Cloud existente: podem consumir sua franquia/créditos e gerar cobrança conforme seu plano e uso. Não foi consultada a franquia atual; não afirmar custo total zero. O agendamento local também consome recursos do banco.

## Arquivo para revisão e próxima autorização

SQL completo: `docs/temp-email/mail-tm-storage.proposed.sql`, deliberadamente fora de `supabase/migrations`. Este SQL não inclui chave, conexão Mail.tm nem HTTP.

Após aprovação: aplicar exatamente o SQL aprovado pelo recurso de migração; gerar a chave segura; implementar adaptador cifrado, trava por proprietário, retomada de criação incerta e limite coordenado; manter desligado até autorização de teste. Verificar as novas regras e então fazer o teste real exclusivamente Admin. Recebimento só comprovado quando chegar a mensagem enviada pela proprietária. Liberação a clientes continua fora do escopo e a permissão pública do Mail.tm permanece pendente.
