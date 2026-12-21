# Reversão preparada — não executar

> Procedimento atualizado v3 em preparation-v3.md: código de admissão precisa convergir antes de confiar na pausa; preservar confirmação/fila e SQL protetor em falha. Artefato publicado indicado por metadados foi identificado, mas reversão hospedada recuperável ainda não certificada.

## Antes da execução autorizada

1. Registrar revisão implantada, artefato recuperável e definições atuais com `pg_get_functiondef`, owner/ACL e grants, sem incluir credenciais.
2. Conferir compatibilidade da versão anterior com funções aditivas e trava endurecida; testar a combinação em base isolada.
3. Validar contenção do checkout e das novas compras de Proxy, drenagem de operações já iniciadas e continuidade dos avisos de pagamento. Controle de compra sozinho não interrompe pagamentos.
4. Não prosseguir se falta baseline recuperável ou se ciclo de vida/residencial continuam incompatíveis.

## Gatilhos

Erro de versão/dependência, acesso indevido, tentativa duplicada, entrega sem credenciais completas ou regressão de sync. Informar dono e usar somente contenção aprovada, nunca zerar tentativas.

## Recuperação segura

- Priorizar correção adiante mantendo validação e trava. Versão antiga tem falsa entrega: não a reativar para compras novas sem contenção.
- Reverter aplicação apenas ao artefato previamente certificado, sem remover funções protetoras compatíveis.
- Restaurar definição SQL só após comparar com captura hospedada e obter autorização específica. Não há script de DROP/limpeza ou restauração insegura neste pacote.
- Nunca excluir acessos/UUID/eventos, desfazer pagamentos, resetar tentativas ou reabrir manual_delivered. PX-001016 e Financeiro fora do alcance.
- Conferir por leitura versão, grants, preservação de registros e nenhum pedido comprado duas vezes. Só retomar após corrigir causa e autorização aplicável.

## Limite

Reversão ao baseline candidato com compra contida foi testada localmente; recuperação adiante preservou UUID e entregou sem recompra. Finalizador anterior irrestrito reproduziu falsa entrega e está REPROVADO. Ver blockers-review.md e fixtures anteriores. Não é reversão hospedada testada; nenhuma mudança hospedada criou backup ou interrompeu serviço.