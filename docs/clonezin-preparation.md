# Clonezin — preparação e próxima autorização

## Feito
- Conexão privada criada pelo formulário seguro e vinculada ao projeto.
- Consulta real do produto 49250 validada pelo conector e pelo caminho de credenciais utilizado pelo aplicativo. Última consulta nesta preparação retornou 672 unidades; estoque variável.
- Conector de leitura exclusivamente no servidor e função protegida por autenticação, permissão `catalog:write` e regra MFA existente.
- Admin → Produtos: ação **Instagram IT2 · Clonezin** consulta o fornecedor e abre o cadastro existente preenchido por R$ 2,50, oculto e inativo. Salvar é uma ação explícita; nenhum registro de produto foi criado nesta preparação.
- Validação simulada do produto, preço, limites, formato anunciado e quantidade da entrega. Sem compras reais ou função POST de compra.

## Proposta mínima de banco — NÃO APLICADA

Criar somente uma tabela dedicada `public.clonezin_fulfillments`:

| Campo | Finalidade |
| --- | --- |
| id (UUID) | Identificação da tentativa |
| order_item_id (UUID, único) | Uma tentativa automática por item de pedido |
| owner_user_id (UUID) | Vínculo ao comprador conferido no pedido |
| external_product_id (inteiro) | Identificação do produto Clonezin |
| quantity (inteiro positivo) | Quantidade original do pedido |
| status | claimed, dispatched, received, delivered ou indeterminate |
| supplier_transaction_id (texto, único quando presente) | Referência devolvida pelo fornecedor |
| encrypted_payload (texto) | Unidades cifradas AES-GCM, nunca resposta em claro |
| created_at / dispatched_at / received_at / delivered_at | Datas da execução |
| failure_code (texto) | Código seguro; nunca corpo do fornecedor ou credenciais |

### Proteção e coordenação
- Sem acesso `anon` ou `authenticated`; apenas serviço, com RLS habilitada e concessões explícitas sem TRUNCATE para usuários públicos.
- Inserção única antes do despacho, usando a unicidade de `order_item_id` como exclusão entre instâncias. Revalidar pedido, pagamento confirmado, quantidade e produto no servidor antes do claim.
- Não expirar nem reaproveitar uma tentativa despachada. Falha ambígua bloqueia nova compra e exige revisão.
- Cifrar unidades antes de persistir usando segredo próprio, com AAD vinculada ao comprador, pedido e tentativa. Gerar o segredo apenas depois da aprovação da preparação correspondente.
- Após recebimento íntegro, publicar a entrega no mecanismo existente apenas para o comprador. A finalização deve ser transacional e idempotente, mantendo referência e unidades para recuperação sem recompra.
- Nenhuma rotina periódica nova. Nada alterado nos pedidos, pagamentos, carteira, estoque ou entregas históricas.

### Impacto e reversão
- Uma tabela vazia e operações de finalização dedicadas; não migra registros históricos nem altera colunas existentes.
- Antes de qualquer despacho, desfazer retirando o código e removendo a tabela vazia e suas funções. Depois de tentativa real, nunca apagar o registro para “liberar” recompra; preservar histórico e desativar novas compras.
- Usa Lovable Cloud existente; nenhuma contratação nova nesta preparação. Armazenamento e chamadas consomem os recursos do plano; compras futuras consomem saldo Clonezin. Não foi estimada margem em BRL sem cotação confirmada do fornecedor.

## Dependências antes de compras
1. Aprovação específica do armazenamento acima; SQL e aplicação ficam para a próxima etapa.
2. Resolver autenticação do POST: a documentação recebida exige `api_key` no formulário, enquanto a conexão criada injeta em query string. Não assumir que o fornecedor aceita ambos e não acessar a credencial por fora da conexão.
3. Confirmar formato real: nome anuncia quatro campos; exemplo enviado possui dois. A validação preparada recusa duas posições.
4. Implementar e testar claim/concorrência, recuperação e entrega com persistência real isolada antes de habilitar checkout.
5. Autorização separada para qualquer compra real e para ativação/publicação.

## Não comprovado
- Cadastro e consulta pela tela em sessão Admin real: a sessão de teste da proprietária não foi utilizada nem recriada.
- POST de compra, recebimento real das unidades e entrega ao comprador: não executados.
- Conector de leitura e rascunho de catálogo não significam que a entrega automática esteja pronta.