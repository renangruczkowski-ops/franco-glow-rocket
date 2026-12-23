# Auditoria de recuperacao - 2026-12-23

## Contexto
Projeto de recuperacao: renangruczkowski-ops/franco-glow-rocket (main, base 47dd12a).
Referencia original local: C:\Users\Michele\Documents\Franco-Security\franco-original (branch security/franco-hardening).
Esta auditoria nao restaurou bases de dados e nao alterou o site publicado.

## Verificacoes locais
- Compilacao de producao (vite build): concluida; avisos de API depreciada inputValidator em diversos modulos.
- Bateria direcionada: 33 testes aprovados em 4 arquivos.
- Suite completa (primeira execucao): 990 aprovados, 1 falhou de 991 testes em 140 arquivos.
- O teste isolado do modulo SMS que falhou na suite completa passou posteriormente: 29/29. Investigar potencial instabilidade de temporizacao na execucao concorrente.
- Checagem TypeScript inicial: falha TS2339 no modulo Sicoob.
- Correcao aplicada em src/lib/sicoob.functions.ts: acessar result apenas se applySicoobCob retornar matched=true.
- Checagem TypeScript apos correcao: sem erros registrados.
- Teste isolado do webhook Sicoob: aprovado.

## Diferencas entre copias
A referencia original tem arquivos de reforco de cadastro e suporte ausentes na recuperacao: auth-turnstile, phone-confirmation, signup-security, support-plain-text e testes relacionados.
A recuperacao tem alteracoes recentes de Notion, sessao de recuperacao e catalogo. Nao copiar arquivos indiscriminadamente. Exige merge cuidadoso e avaliacao de backend.

## Pendencias de maior risco
- Validar dados historicos, clientes, estoque, pedidos e pagamentos apenas via backup autorizado.
- Verificar credenciais e webhooks em ambiente adequado sem habilitar cobrancas reais por teste.
- Fazer auditoria visual do site oficial vs pagina publicada e testar fluxos completos.
- Conferir commits do Lovable publicado vs GitHub main; diferenca de referencias observada.
- Integrar a protecao do cadastro original com testes de regressao, inclusive barreiras server-side.
- Revisar avisos deprecados do TanStack Start e confirmar compatibilidade antes de alterar em massa.

## Preservacao
Nao modificar nem enviar alteracoes ao repositorio de origem francocontingencia/franco-rocket-glow.
Nao publicar em producao ate as correcoes serem verificadas.
