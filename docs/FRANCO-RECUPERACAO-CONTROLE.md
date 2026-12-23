# Franco Glow Rocket — controle central da recuperação
Atualizado: 2026-12-23. Qualquer agente deve ler este arquivo primeiro. Não salvar segredos nem dados pessoais aqui.

## Identificadores (não são segredos)
- Lovable: projeto `b305bf3f-1675-44e3-b318-b868a2ca7087`; banco da cópia `olobenqtizjxaplllvbb` (Lovable Cloud).
- Origem: `olryzwaypfxyveomoyjd` (só URL + chave pública no `.env` do clone original; sem acesso administrativo).
- `yqrvfihainrcyxuocbmq` = projeto Supabase pessoal inativo, sem relação com a Franco. **Não restaurar.**
- GitHub dev: `renangruczkowski-ops/franco-glow-rocket`. Original (não tocar): `francocontingencia/franco-rocket-glow`.
- Windows: `C:\Users\Michele\Documents\Franco-Security\{franco-glow-rocket,franco-original,dados-privados-migracao-2026-12-23}`. Git em `C:\Program Files\Git\cmd\git.exe` (fora do PATH).

## Versionamento e sincronização
| Commit | Conteúdo |
|---|---|
| 7072f15 | correção Sicoob + auditoria |
| 960a2be | documentação/estrutura histórica (migração 0013 como referência) |
| a2a8836 | interface do histórico recuperado (clientes/pedidos) |
| 38e9832 | reforço de cadastro e suporte da cópia original |
- `main` do GitHub e o clone do desktop estavam iguais em 38e9832 ao final do trabalho de código (a conferir com `git log -1`).
- **Divergência com o Lovable:** o commit `7594422…` informado pelo Lovable **não existe** no histórico do GitHub (8 commits; verificado após `fetch --unshallow`). Logo, ou o Lovable aponta para outro repositório/branch, ou a sincronização está desligada. Sem acesso à árvore do Lovable, não é possível dizer se há conteúdo diferente da migração 0013.
- Para reconciliar (ação do dono ou ChatGPT, em modo leitura): no Lovable, abrir Settings → GitHub e anotar repositório e branch conectados; abrir o histórico do commit `7594422` e listar os arquivos alterados. Só então decidir entre trazer o diff para uma branch de revisão no GitHub ou reconectar. **Sem force push; não sobrescrever o que o Lovable tem.**
- Publicação: **não publicada**. Lovable em `needs_attention` / `out_of_credits`.

## Feito e verificado
- Interface admin do histórico (aba em Clientes e Pedidos; só Super Admin; busca, filtro, paginação, ficha, CSV auditado). Testada por código (unitários), **não** com dados reais.
- Reforço de cadastro/suporte integrado ao código (domínios, telefone, Turnstile opcional, `SupportPlainText`, gate de contato verificado desligado).
- Schema: `supabase/migrations` idêntica à da cópia original (102 arquivos, 0 diferenças).
- Qualidade: tsc sem erros; 146 arquivos / 1030 testes aprovados (inclui 9 testes das funções de servidor do histórico: acesso só Super Admin, falha de consulta ≠ lista vazia, busca sanitizada, paginação, exportação cancelada sem auditoria); build ok em 38e9832.
- Varredura local: sem segredos no repositório; nenhum CSV/DPAPI/.env versionado.
- `bun audit`: de 12 para 8 vulnerabilidades (3 altas) após `bun audit fix` (só lockfile, mesmas faixas de versão; tsc, 1030 testes e build ok). Restam, bloqueadas por faixas de dependentes: `domutils` (2 altas, via `htmlparser2`), `esbuild` 0.18 (via `@esbuild-kit`, ferramenta de dev) e `zod` 3.25.76 (alta; exige 4.6.6+, migração de versão maior a planejar). Avaliação do `zod`: o webhook público de pagamento valida HMAC, limita corpo a 64 KB e tem limite por IP; os únicos `z.record/z.array` sem `.max` com entrada externa são formulários só de administrador; não há entrada pública sem limite → risco prático baixo, sem alteração de código.

## NÃO feito / não comprovado
- Nenhuma consulta ao Lovable Cloud foi feita pelo Claude Code (sem conector). Contagens do banco citadas em outros documentos vêm do ChatGPT e de `RECUPERACAO-DADOS-OFICIAL`; contagens por estatística do Postgres podem ser estimativas — rodar A1.
- Barreiras de backend (hook de cadastro, cota de chamados) **não aplicadas**; `FRANCO_REQUIRE_VERIFIED_PHONE` desligado; Turnstile sem chave.
- Vínculos cliente↔pedido, itens, entregas, chamados (75), cupons, carteira, fidelidade: sem fonte exportada ainda.
- Estoque: 25 unidades só no backup DPAPI (preso à conta Windows); no banco há 6 itens.
- Comparação com o oficial: feita para rotas (17/17 existem), menu/rodapé (conferem), `<title>` (9/9 conferem) e página estática `/email-temporario` (visual idêntico); ver `docs/MATRIZ_PARIDADE.md` e `docs/paridade/`. **Não feita:** páginas dependentes de dados (precisam do banco), painel `/admin` do oficial (exige sessão autorizada) e catálogo (oficial 12 públicos × cópia 14 visíveis → consulta A18). Notion/Drive/Obsidian/agente de suporte: não executados.
- Acesso de rede: ambiente pessoal `franco-glow-rocket` criado com `francocontingencia.com` e `www.francocontingencia.com` liberados (leitura de páginas públicas).

## Próximas ações (ordem)
1. ChatGPT/Lovable executa a Parte 1 de `docs/LOVABLE-CLOUD-PENDENCIAS.md` e devolve resultados; atualizar este arquivo.
2. Validar a UI de histórico com os dados reais (212/145) em modo leitura.
3. Reconciliar GitHub × Lovable (seção acima).
4. Pedir ao dono da infraestrutura original exportação oficial (clientes/UUID, itens de pedido, chamados, cupons, carteira).
5. Decidir e executar a Parte 2 (gravações) com aprovação.
6. Matriz de paridade visual/funcional com Playwright; depois integrações; depois migrar dependências (zod 4).

## Regras permanentes
Sem force push; sem tocar o repositório original; sem segredos/dados pessoais no GitHub; sem cobrança/entrega/notificação em importações históricas; migrações de schema pelo Lovable; não desativar RLS.
