# Segurança

## Papéis
Guardados em tabela própria (`user_roles`), nunca no perfil. Papéis: super_admin, admin, catalog_manager, order_manager, support_agent, finance_manager, content_manager, security_manager. Permissões por módulo/ação em `role_permissions` (61 regras; 24 para admin, 10 exclusivas de super_admin). Toda função do servidor confere o papel; esconder menu não é a proteção.

Contas hoje: Franco — super_admin (convite ainda não aberto); Renan — admin (confirmado).

## Proteção dos dados
- As 102 tabelas públicas têm proteção por linha ligada (conferido em 18/12).
- Unidades de estoque e conteúdo de entrega: leitura pública = 0 (teste de 18/12); só o dono do pedido lê a própria entrega.
- Carteira: livro imutável; crédito só por funções privadas com origem registrada; crédito sem origem congela a conta e gera alerta.
- Registro de auditoria imutável (`admin_audit_log`).
- Endereços IP só da borda confiável; apagados após 180 dias.

## Segredos
Ficam só em Configurações do projeto › Segredos; nunca em código, chat ou navegador. Presentes hoje (apenas nomes): chave e token do Asaas **Sandbox**, chave do e-mail temporário e as chaves gerenciadas pela plataforma. Ausentes: Sicoob, Asaas produção, Binance, Notion, ProxyBR, SMS. A chave de serviço e a senha do banco não ficam disponíveis no Lovable Cloud.

## Autenticação e recuperação
- Entrada por e-mail e senha ou Google; convites e nova senha pelo e-mail oficial.
- Erros de entrada não revelam se o e-mail existe.
- Conta bloqueada só vê contato e sair.
- Verificação em duas etapas do painel: **desligada** hoje — recomendada antes de operar em produção.

## Pagamentos
Confirmação apenas pelo aviso autenticado do provedor, relido no provedor antes de liberar. Sem token → recusado (401). Aviso repetido não entrega de novo. Cobrança real do Asaas exige `ASAAS_CHARGES_ENABLED="true"` (ausente).

## Ambientes
Prévia e site publicado usam a **mesma base**. Testes usam produto e lote marcados como Sandbox, que não se misturam com produção (regra no banco). Não existe ainda uma base de homologação separada.

## Pendências
1. Franco confirmar a conta de Super Admin.
2. Ligar a verificação em duas etapas do painel.
3. Decidir sobre base de homologação separada antes de migrar dados reais.
