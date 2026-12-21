# Ponte Sicoob (produção)

Serviço pequeno que guarda o certificado do Sicoob e repassa as chamadas PIX do site.

1. Servidor com Node 18+ e HTTPS (ex.: Render, Railway, Fly.io ou VPS com proxy HTTPS).
2. Envie `server.mjs` e o certificado `.pfx`.
3. Configure: `SICOOB_CLIENT_ID`, `SICOOB_PFX_PATH`, `SICOOB_PFX_PASSWORD`, `SICOOB_BRIDGE_SECRET` (uma senha longa aleatória, a mesma salva no site), `PORT`.
4. Rode `node server.mjs`. Confira `GET /health`.
5. Rode `node test-isolado.mjs` (só lê, não cobra).
6. Passe o endereço HTTPS da ponte para ligar no site.
