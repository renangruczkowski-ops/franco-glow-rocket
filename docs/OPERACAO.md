# Operação do dia a dia

## Estoque
1. Admin › Estoque › **Cadastrar lote de estoque**.
2. Escolha o produto, dê nome ao lote e a origem, escolha o ambiente (Produção para venda real).
3. Cole as unidades (uma por linha, blocos "Produto:" ou grade do formato confirmado).
4. **Analisar antes de importar**: se houver qualquer problema, nada é importado; corrija e analise de novo.
5. **Confirmar e importar lote**. Em Produção a unidade aparece na vitrine na hora.
Guia completo: `Guia_Importacao_Estoque_Franco_Glow_Rocket.md` (em Arquivos).

## Produtos
Admin › Produtos e categorias. "Visível para clientes" e "Disponível para compra" são coisas diferentes. Produto com pedido não é apagado: é arquivado.

## Pedidos
Admin › Pedidos. Abas separam compras reais de testes. A coluna "O que recebeu" mostra a entrega sem abrir a conta do cliente.

## Pagamentos
Admin › Cobranças PIX define quem pode pagar por Pix (todos / só Admin / desligado) e o provedor. Não troque o provedor sem as chaves de produção cadastradas.

## Suporte
Admin › Suporte: filtros por situação e prioridade, respostas rápidas. O cliente acompanha em Mensagens/Suporte.

## Conteúdo
Banners da Home (visitantes) e Banners do cliente logado têm telas separadas. Visibilidade das seções só vale depois de "Salvar e aplicar".

## Integrações
Admin › Integrações mostra o estado real de cada API. "Não configurado" significa sem chave: cadastre em Configurações do projeto › Segredos e teste primeiro em Sandbox.

## Cópia de segurança
Exportação de dados: Mais › Banco de dados › Gerenciar › Configurações › Exportar dados. Guarde o arquivo em local privado. O código fica versionado no repositório do projeto; conecte o GitHub para ter uma cópia fora da plataforma.
