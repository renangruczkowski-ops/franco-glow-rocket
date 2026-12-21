# Binance Pay — validação de assinatura dos avisos (proposta, NÃO aplicada)

Status: verificação IMPLEMENTADA (src/lib/binance-webhook-signature.ts) e testada com chaves fictícias. Binance Pay DESLIGADO. Nada publicado.
Documentação não define tolerância de horário: janela de ±5 min, cache de 1 h e nova busca de certificado desconhecido no máximo a cada 60 s são regras do projeto.

## Referência oficial
https://developers.binance.com/docs/binance-pay/webhook-common (Webhook Common Rules)
https://developers.binance.com/en/docs/products/binance-pay-merchant/webhook-query-certificate (Query Certificate)

Requisitos: cabeçalhos BinancePay-Certificate-SN, -Nonce (32 caracteres), -Timestamp (ms), -Signature.
Payload = timestamp + "\n" + nonce + "\n" + corpo_bruto + "\n"; assinatura Base64; verificação RSA com SHA256
usando a chave pública "certPublic" obtida pela API Query Certificate. Verificação é obrigatória.

## Situação atual
- Rota de aviso não verifica assinatura; segurança depende de reconsultar o pedido no Binance (status pago, USDT, valor exato).
- Não atende ao requisito oficial de verificação.

## Proposta
1. Ler corpo bruto; exigir os 4 cabeçalhos; nonce com 32 caracteres; rejeitar timestamp fora de ±5 min.
2. Buscar certPublic via Query Certificate (assinada com as credenciais do servidor), cache curto por Certificate-SN; SN desconhecido força nova consulta.
3. Verificar RSA-SHA256 com WebCrypto (compatível com o servidor de borda). Falha → 401, sem consulta, sem crédito.
4. Manter a reconsulta direta ao Binance e as travas/idempotência atuais.
5. Testes fictícios com par de chaves gerado localmente: válida, alterada, ausente, vencida, SN desconhecido.

## Teste de avisos simultâneos — PENDENTE
Não existe banco isolado próprio; preview e site publicado usam o mesmo banco. Requisito: backend separado
(cópia do esquema, sem dados reais) para disparar dois avisos ao mesmo tempo e confirmar um único crédito/entrega.

## Pendências mantidas
Configuração comercial, cotação USDT/BRL, cadastro do endereço de aviso, teste real autorizado.

## Ajustes de 20/10/2026 (implementados, Binance Pay ainda DESLIGADO)
- Chave pública: aceita PEM SPKI, PEM PKCS#1 ("RSA PUBLIC KEY"), "\n" escapados e Base64 puro; chave ilegível é ignorada sem derrubar as outras.
- Reenvios: horário até 5 min no futuro; assinados até 24 h no passado aceitos (marcados `resent`), pois o pagamento é sempre reconsultado e a confirmação é idempotente. Assinatura continua obrigatória.
- Falha de rede ao buscar certificado sem chave em cache → 503 (Binance reenvia), não 401.
- Respostas: sucesso = HTTP 200 + {"returnCode":"SUCCESS","returnMessage":null}; recusas/erros = {"returnCode":"FAIL"} com 400/401/413/503.
- BTC: createOrder não envia lista de moedas permitidas → vale o perfil Merchant. Nenhuma mudança necessária no código.
