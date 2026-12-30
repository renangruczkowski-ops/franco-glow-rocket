import { createFileRoute } from "@tanstack/react-router";

// Somente leitura: versão publicada + verificações de regras. Sem dados de clientes, sem cobranças.
export const Route = createFileRoute("/api/public/version")({
  server: {
    handlers: {
      GET: async () => {
        const { BUILD_MARKER } = await import("@/lib/build-marker");
        const { pixProvider, walletTopupUsesSicoob } = await import("@/lib/pix-provider.server");
        const { countRevenueCouponRedemptions } = await import("@/lib/finance-metrics");
        const provider = await pixProvider();
        const { PROXY_EXPIRY_CUTOFF } = await import("@/lib/proxy-expiry");
        // Pior caso: mesmo com o checkout Sicoob liberado, a recarga só usa Sicoob se ele for o provedor oficial.
        const walletTopup = walletTopupUsesSicoob(provider, true) ? "sicoob" : provider;
        // Amostra fictícia fixa: 1 pedido pago + 1 cancelado + 1 sem pedido → regra nova conta 1 (antiga contaria 3).
        const couponSample = countRevenueCouponRedemptions(
          [{ order_id: "a" }, { order_id: "b" }, { order_id: null }],
          ["a"],
        );
        return Response.json(
          {
            build: BUILD_MARKER,
            pixProvider: provider,
            walletTopupProvider: walletTopup,
            couponRuleSample: { expected: 1, got: couponSample },
            proxyExpiryCutoff: PROXY_EXPIRY_CUTOFF,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
