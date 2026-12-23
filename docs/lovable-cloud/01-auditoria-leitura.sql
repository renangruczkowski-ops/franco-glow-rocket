-- ============================================================================
-- FRANCO GLOW ROCKET — AUDITORIA SOMENTE LEITURA (Lovable Cloud / olobenqtizjxaplllvbb)
-- Todas as consultas são SELECT. Nenhuma altera dados. Execute cada bloco em separado
-- e cole o resultado de volta (sem e-mails/dados pessoais: os blocos já agregam).
-- ============================================================================

-- A1. Contagem EXATA de todas as tabelas do schema public (substitui estatísticas estimadas)
select table_name,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text::bigint as exact_count
from information_schema.tables
where table_schema = 'public' and table_type = 'BASE TABLE'
order by table_name;

-- A2. RLS por tabela e quantidade de políticas (tabelas sem RLS = risco)
select c.relname as tabela, c.relrowsecurity as rls, c.relforcerowsecurity as rls_forcada,
       (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by c.relrowsecurity, c.relname;

-- A3. Tabelas legacy_* NÃO podem ter acesso para anon/authenticated (esperado: 0 linhas)
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name like 'legacy\_%' escape '\'
  and grantee in ('anon', 'authenticated', 'PUBLIC');

-- A4. Privilégio TRUNCATE para anon/authenticated em qualquer tabela public (esperado: 0 linhas)
select table_name, grantee
from information_schema.role_table_grants
where table_schema = 'public' and privilege_type = 'TRUNCATE' and grantee in ('anon', 'authenticated');

-- A5. Histórico recuperado: resumo oficial e conferência com os números esperados
select public.legacy_history_summary_service();
-- esperado: customers 212 (active 74, blocked 104, pending 34); orders 145
--           (completed 90, delivered 6, awaiting_delivery 3, awaiting_payment 15, cancelled 31)

-- A6. Duplicidades em legacy_customers (por e-mail normalizado) — somente contagem
select count(*) as emails_repetidos
from (select email_normalized from public.legacy_customers where email_normalized is not null
      group by 1 having count(*) > 1) d;

-- A7. Vínculos comprovados (esperado hoje: 0 e 0)
select (select count(*) from public.legacy_customers where auth_link <> 'none') as clientes_vinculados,
       (select count(*) from public.legacy_orders where customer_email_normalized is not null) as pedidos_vinculados;

-- A8. Lotes e problemas de importação
select kind, file_rows, inserted_rows, updated_rows, unchanged_rows, duplicate_rows, created_at
from public.legacy_import_batches order by created_at;
select count(*) as problemas from public.legacy_import_issues;

-- A9. Migrações aplicadas (confirma que 0013 já foi executada; não reaplicar)
select version, name from supabase_migrations.schema_migrations order by version;

-- A10. Barreiras de segurança do cadastro/suporte (esperado hoje: AUSENTES; ver docs/security-hardening)
select
  exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'franco_before_user_created') as hook_cadastro_existe,
  exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'franco_guard_support_rate') as funcao_cota_suporte_existe,
  exists (select 1 from pg_trigger where tgname = 'franco_support_ticket_rate' and not tgisinternal) as trigger_chamados,
  exists (select 1 from pg_trigger where tgname = 'franco_support_message_rate' and not tgisinternal) as trigger_mensagens;

-- A11. Papéis administrativos (apenas agregado; sem identificar pessoas)
select role::text, count(*) from public.user_roles group by 1 order by 1;

-- A12. Catálogo: visíveis/ocultos/teste e estoque por produto (sem conteúdo de unidades)
select id, name, visible, active, is_sandbox
from public.products order by id;
select product_id, status, count(*) from public.inventory_items group by 1, 2 order by 1, 2;

-- A13. Estoque x reservas x pedidos (consistência)
select (select count(*) from public.inventory_reservations) as reservas,
       (select count(*) from public.inventory_movements) as movimentos,
       (select count(*) from public.order_item_deliveries) as entregas;

-- A14. Buckets de Storage e políticas (nomes e visibilidade apenas)
select id, name, public from storage.buckets order by name;

-- A15. Funções SECURITY DEFINER sem search_path fixo (risco)
select n.nspname, p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
order by 2;

-- A16. Agendamentos (se pg_cron estiver instalado)
select jobname, schedule, active from cron.job order by jobname;

-- A17. Integrações: estado sem expor segredos (NÃO selecionar secret_alias nem notes)
select provider, environment, status, last_checked_at, left(coalesce(last_error, ''), 80) as ultimo_erro
from public.api_integrations order by provider, environment;

-- A18. Catálogo público: cópia x oficial (referência: docs/paridade/oficial-publico-2026-12-23.json)
-- Oficial público em 23/12/2026 = 12 produtos: 213,214,216,222,223,228,275,276,277,280,284,285.
-- A cópia registrava 14 visíveis. Esta consulta mostra a diferença nos dois sentidos.
with oficial(id) as (values (213),(214),(216),(222),(223),(228),(275),(276),(277),(280),(284),(285)),
copia as (select id, name from public.products where visible and active and not coalesce(is_sandbox, false) and deleted_at is null)
select coalesce(o.id, c.id) as id, c.name,
       case when o.id is null then 'SO_NA_COPIA' when c.id is null then 'SO_NO_OFICIAL' else 'IGUAL' end as situacao
from oficial o full join copia c on c.id = o.id
order by situacao desc, 1;
