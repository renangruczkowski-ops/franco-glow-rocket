# Pendências que dependem do Lovable Cloud

Estado em 2026-12-23. Banco da cópia: `olobenqtizjxaplllvbb` (Lovable Cloud). O Claude Code **não tem** conector Lovable nesta sessão
(o Supabase pessoal conectado, `yqrvfihainrcyxuocbmq`, está inativo e não tem relação com a Franco; não foi restaurado).
Nada abaixo foi executado. Marque como executado **somente** com confirmação real do resultado.
Regra do `AGENTS.md`: alterações de schema passam pelo Lovable; não editar `drizzle/` nem `supabase/migrations/` à mão.

## Parte 1 — LEITURA (executar primeiro, risco zero)
| # | Objetivo | Ação | Tabelas | Resultado esperado | Validação |
|---|---|---|---|---|---|
| L1 | Contagem exata e RLS de todas as tabelas | `docs/lovable-cloud/01-auditoria-leitura.sql` A1–A4 | todas (public) | 107 tabelas; `legacy_*` sem grants a anon/authenticated; 0 TRUNCATE | colar resultado no controle |
| L2 | Conferir histórico importado | A5–A8 | legacy_* | 212/74/104/34 e 145/90/6/3/15/31; 0 vínculos; 0 problemas | bater com `RECUPERACAO-DADOS-OFICIAL` |
| L3 | Migrações realmente aplicadas | A9 | supabase_migrations | 0013 presente; sem lacunas | comparar com `supabase/migrations` (102) |
| L4 | Confirmar se barreiras de segurança estão aplicadas | A10 | pg_proc/pg_trigger | hoje esperado: tudo `false` | decide a Parte 2 |
| L5 | Catálogo/estoque/storage/cron/integrações | A11–A17 | products, inventory_*, storage, cron, api_integrations | 24 produtos; 6 itens de estoque | reconciliar com produtos oficiais |

## Parte 2 — GRAVAÇÃO (exige aprovação do dono; fazer só depois da Parte 1)
| # | Objetivo | Ação | Risco | Pré-requisitos | Validação | Rollback |
|---|---|---|---|---|---|---|
| G1 | Cota de chamados por conta (anti-spam) | aplicar `docs/security-hardening/support-rate-limit.staged.sql` pelo Lovable | médio: `SECURITY DEFINER`; bloqueia >5 chamados/h e >20 msgs/10 min por conta | testar em banco isolado; revisar RLS e fluxos de equipe | cliente cria chamado normal; 6º chamado na hora é recusado; equipe responde | `drop trigger franco_support_ticket_rate ...; drop trigger franco_support_message_rate ...; drop function franco_guard_support_rate()` |
| G2 | Validar cadastro no servidor (Gmail/Outlook/iCloud + celular) | aplicar `signup-hook.staged.sql` e habilitar **Before User Created hook** no Auth | **alto**: pode bloquear todo cadastro/convite/OAuth se mal configurado | testar convite de equipe e contas existentes; ter rollback pronto | cadastro com domínio fora da lista recusado; Gmail aceito; admin consegue convidar | desabilitar o hook no Auth; `drop function public.franco_before_user_created(jsonb)` |
| G3 | Turnstile no Auth | ativar CAPTCHA no Supabase Auth com secret só no painel; definir `VITE_TURNSTILE_SITE_KEY` | médio | chaves do Cloudflare (ação do dono) | login/cadastro/reenvio exigem token | desativar CAPTCHA |
| G4 | Exigir celular verificado na compra | `FRANCO_REQUIRE_VERIFIED_PHONE=true` | **alto**: bloqueia compras se o SMS não funcionar | provedor SMS real validado; e-mail confirmado | compra com contato verificado passa; sem verificação, recusa | voltar a `false` |
| G5 | Regenerar tipos do Supabase para incluir `legacy_*` | pedir ao Lovable regenerar `types.ts` | baixo | — | `tsc` sem erro | reverter arquivo |

Não executar G2/G4 antes de L4 e de um teste real de SMS/e-mail. Não desativar RLS para contornar erro.

## Parte 3 — Bloqueios externos (sem solução por código)
| Bloqueio | Causa | Já tentado | Falta | Próxima ação |
|---|---|---|---|---|
| Sem acesso SQL ao Lovable Cloud no Claude Code | conector não disponível nesta sessão | listar conectores, ToolSearch "lovable" | conector ou execução via ChatGPT/Lovable | ChatGPT executa a Parte 1 e devolve resultados |
| Banco original `olryzwaypfxyveomoyjd` | `.env` do clone original só tem URL e chave pública (publishable); nenhuma chave de serviço | leitura apenas dos nomes de variáveis e do ref | exportação autorizada do proprietário ou acesso de leitura | pedir ao dono da infraestrutura original export oficial (clientes, pedidos, itens, chamados, UUIDs) |
| Commit do Lovable `7594422` fora do GitHub | o histórico do GitHub tem 8 commits e não contém esse objeto | `git cat-file` após `fetch --unshallow` | ver o diff do Lovable | abrir o histórico no Lovable e exportar/sincronizar via GitHub conectado (ver controle) |
| Lovable `out_of_credits` | créditos esgotados | — | recarregar créditos | continuar por código/GitHub |
