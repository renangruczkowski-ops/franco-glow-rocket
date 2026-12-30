import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canUseQa, loadCatalog } from "@/lib/proxy.functions";

const SYSTEM = [
  "Você é consultor técnico de proxies da Franco Contingência.",
  "Recomende de 1 a 3 planos APENAS da lista de catálogo fornecida, usando o campo code exato.",
  "Baseie-se no uso pretendido e nos requisitos do cliente (protocolo, localização, quantidade, estabilidade, rotação).",
  "Nunca invente planos, preços, países, velocidades ou garantias que não estejam no catálogo.",
  "Se nenhum plano atender bem, devolva lista vazia e explique no resumo o que falta.",
  "Escreva em português do Brasil, frases curtas e simples.",
].join(" ");

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "recommendations"],
  properties: {
    summary: { type: "string" },
    recommendations: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["code", "reason", "suggested_setup"],
        properties: {
          code: { type: "string" },
          reason: { type: "string" },
          suggested_setup: { type: "string" },
        },
      },
    },
  },
};

export const recommendProxyPlans = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        usage: z.string().trim().min(5).max(1000),
        requirements: z.string().trim().max(1000).default(""),
      })
      .strict()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { qa } = await canUseQa(context.userId);
    const { plans } = await loadCatalog(qa);
    const orderable = plans.filter((p) => !p.unavailable_reason);
    if (!orderable.length)
      return {
        summary: "Nenhum plano de proxy está disponível para contratação no momento.",
        recommendations: [],
      };
    const catalog = orderable.map((p) => ({
      code: p.code,
      nome: p.public_name,
      tipo: p.product_kind,
      resumo: p.short_description,
      protocolos: p.protocols,
      localizacoes: p.locations,
      quantidade: `${p.min_quantity}-${p.max_quantity}`,
      ciclo_dias: p.cycle_days,
      preco: p.price_cents == null ? "sob consulta" : `R$ ${(p.price_cents / 100).toFixed(2)}`,
    }));
    const { streamResponseText } = await import("@/lib/ai-gateway.server");
    const text = await streamResponseText(
      {
        input: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: `Uso pretendido:\n${data.usage}\n\nRequisitos de conexão:\n${data.requirements || "não informados"}\n\nCatálogo (JSON):\n${JSON.stringify(catalog)}`,
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "proxy_recommendation",
            strict: true,
            schema: SCHEMA,
          },
        },
      },
      "Recomendação",
    );
    let parsed: {
      summary: string;
      recommendations: { code: string; reason: string; suggested_setup: string }[];
    };
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("A recomendação veio incompleta. Tente novamente.");
    }
    const byCode = new Map(orderable.map((p) => [p.code, p]));
    const recommendations = parsed.recommendations
      .flatMap((r) => {
        const p = byCode.get(r.code);
        return p
          ? [
              {
                code: p.code,
                name: p.public_name,
                kind: p.product_kind,
                price_cents: p.price_cents,
                cycle_days: p.cycle_days,
                reason: r.reason,
                suggested_setup: r.suggested_setup,
              },
            ]
          : [];
      })
      .slice(0, 3);
    return { summary: parsed.summary, recommendations };
  });
