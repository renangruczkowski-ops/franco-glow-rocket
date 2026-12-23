# Progresso da recuperação

## 2026-12-23
- **Histórico recuperado (a2a8836):** abas de clientes (212) e pedidos (145) no painel, só Super Admin, via funções server-side; exportação CSV auditada.
- **Paridade de schema:** `supabase/migrations` idêntica à cópia original (102 arquivos, 0 diferenças de conteúdo). A pasta `drizzle/` da original usa outro formato (60 arquivos) e não representa diferença de schema.
- **Reforço de cadastro e suporte integrado** a partir de `franco-original` (branch `security/franco-hardening`):
  - Cadastro sem CPF; só Gmail/Outlook/iCloud; celular normalizado; Turnstile opcional (ativa só com `VITE_TURNSTILE_SITE_KEY`).
  - `PhoneConfirmation` em Dados do responsável; gate de compra `FRANCO_REQUIRE_VERIFIED_PHONE` (desligado por padrão).
  - `SupportPlainText` nas telas de suporte (texto sempre simples).
  - Testes: signup-security, signup-hook, support-rate-limit, identity, auth-page.
  - Mantido da recuperação: `mentorshipToolsPreview = false` (segue o site oficial).
- **SQL preparado, NÃO aplicado:** `docs/security-hardening/*.staged.sql` (hook Before User Created e cota de chamados). Exige revisão em banco isolado e configuração no Auth hospedado; ver `docs/security-hardening/README.md`.
- **Validação:** tsc sem erros; 145 arquivos / 1021 testes aprovados; build concluído.

## Pendências com causa
- Validar os 212/145 registros na interface: o Supabase ligado a esta sessão não é o banco do Lovable (`olobenqtizjxaplllvbb`).
- Aplicar o hook de cadastro/cota de suporte e ativar Turnstile/SMS: dependem de configuração no Auth hospedado e de chaves reais.
