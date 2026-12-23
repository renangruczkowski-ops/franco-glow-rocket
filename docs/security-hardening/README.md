# Franco — security hardening (21/12/2026)
Branch de revisão sobre o histórico do repositório original (base 70fb1f7e), não publicada. Confirmação do projeto hospedado e permissões de backend ainda necessárias. Nenhum deploy ou alteração em dados reais foi realizado.

## Evidências agregadas do painel oficial
211 clientes; 138 novos em 30 dias; 203 cadastros incompletos. Dos contatos visíveis, 118 domínios permitidos e 93 outros; 117 gmail, 1 outlook, 34 euploading, 2 mailinator, 1 mail.tm. Não presumir autoria ou intenção. Lista: 75 ativos, 103 bloqueados, 33 pendentes; panorama indicava 136 bloqueados (métricas divergentes; reconciliar). 75 tickets, 72 abertos, 3 resolvidos. Amostra de 20 títulos: 4 relacionados a acesso, 2 a pagamento, dois pares de títulos repetidos. Não confirma ataque. Panorama: 249 ações auditadas em 7 dias, 20 negativas visíveis de 15/12 (permissões de pedidos, catálogo, integrações e financeiro), nenhum alerta na aba própria, 2FA administrativo desligado. Não houve teste intrusivo, bloqueio manual ou leitura/exportação de CPF. Preservar logs.

## Implantação condicionada
1. Obter repositório e backend oficiais, comparar e integrar a branch sem substituir produção por snapshot.
2. Ativar confirmação de e-mail e telefone em Auth; configurar provedor SMS autorizado e limites nativos por IP, conta, número, envio e verificação. Nunca aceitar envio fictício. Confirmar desafio phone_change de verdade e que alteração do telefone invalida a confirmação anterior. Testar OAuth, convites de equipe e contas existentes.
3. Revisar e aplicar SQL staged fora das migrações gerenciadas; habilitar Before User Created hook na configuração oficial, testando inclusive chamadas diretas e OAuth. Não atualizar usuários existentes. Antes de ativar contas por Google, confirmar fluxo; a criação pela página passa a usar e-mail + senha.
4. Ativar Turnstile no Supabase Auth com chave secreta só no painel, e FRONTEND site key; verificar token no Auth. Nunca confiar no widget isolado. Testar signup, login, recuperação/reenvio e suporte com limite server-side.
5. Depois do SMS e e-mail reais validados, configurar FRANCO_REQUIRE_VERIFIED_PHONE=true no servidor. O gate de identidade existente mantém CPF obrigatório na compra; o formulário de cadastro não pede CPF. Validar TODOS os fluxos de compra e recarga, inclusive chamadas diretas, sem efetuar pagamento real.
6. Antes de liberar, ativar MFA TOTP admin com recuperação e segunda conta testada. Revisar RLS, permissões efetivas, logs, retenção, headers, CSP e rate limits. Não usar IP ou domínio isolado como prova.
7. Rollback: desabilitar gate do telefone, desativar hook e CAPTCHA de forma coordenada se bloquearem o serviço, reverter commit. Não tocar pedidos ou estoque.
8. Somente dados sintéticos em testes. Segredos, dados pessoais, logs brutos e .env não são enviados ao GitHub.

Fontes: OWASP Authentication/MFA Cheat Sheets; Supabase Before User Created (https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook), CAPTCHA (https://supabase.com/docs/guides/auth/auth-captcha), phone update (https://supabase.com/docs/guides/auth/phone-login/update-phone-number); Cloudflare Turnstile; Semgrep, Gitleaks, Dependabot.

## Testes locais
25 testes dirigidos aprovados em cinco arquivos (validação, UI de cadastro/login, identidade, hook SQL e quota de suporte). Gitleaks 8.30.1: zero achados no histórico de 2 commits e no diretório src. npm audit (árvore resolvida pelo npm, não o lock Bun): 0 críticos, 1 alto (zod), 4 moderados (@esbuild-kit/core-utils, @esbuild-kit/esm-loader, drizzle-kit, esbuild). Atualizações de versão devem ser revisadas/testadas separadamente. Semgrep e Dependabot preparados em CI, ainda não executados em produção. Nenhum dado real ou credencial foi salvo.

Build local: npm run build concluído com código 0; nenhuma publicação executada.

## Reteste sobre a base original
- Os 18 arquivos da alteração inicial tinham a mesma base; integração sem conflitos em 70fb1f7e. Build original local aprovado. Gitleaks: zero achados nos quatro commits de segurança e em src; não auditou todo o histórico original.

Reteste adicional: cinco casos isolados do servidor de compra (gate ativo, falta de contato confirmado, erro de provedor, CPF obrigatório e gate desligado). 30 casos dirigidos aprovados no total; nenhuma chamada a Auth real. O workflow usa bunx --no-install vitest run porque não existe script test no package.json.

## Complemento de auditoria (21/12/2026)
Leitura de todos os 75 títulos do painel oficial, quatro páginas. 54 tinham marcador comum de sondagem; 43 continham marcação HTML ou JavaScript no título; 16 indicavam concorrência/ausência de limite (categorias sobrepostas). Chamados repetidos de liberação de carteira por conta de teste também foram observados. Não confirma exploração bem-sucedida, autoria ou intenção criminosa. Não foram abertos os detalhes dos chamados para preservar estado de leitura; análise restrita aos títulos e metadados apresentados. Nenhuma conta, ticket ou pagamento alterado. Nenhum conteúdo bruto de clientes ou payload real armazenado neste relatório.

As telas de suporte já renderizavam texto JSX; mantemos essa proteção e centralizamos a renderização em SupportPlainText com testes de regressão. Quotas SQL continuam staged. Referências: OWASP React Security Cheat Sheet e WSTG API Rate Limiting. Próximo passo: confrontar logs e mensagens com acesso autorizado ao backend, verificar autorização e limites no servidor e registrar evidências com minimização de dados.
