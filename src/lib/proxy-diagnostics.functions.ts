import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const GATEWAY = "https://ai.gateway.lovable.dev/v1/responses";
const MODEL = "openai/gpt-6-astra";

const SYSTEM = [
  "Você é o suporte técnico da Franco Contingência especializado em proxies.",
  "Receba a mensagem de erro do cliente e os dados técnicos do pedido dele.",
  "Responda SEMPRE em português do Brasil, em texto simples e curto, com estas seções:",
  "1) Causa provável (uma frase).",
  "2) Passos de correção (lista numerada, no máximo 5 passos objetivos).",
  "3) Quando abrir chamado no suporte.",
  "Nunca invente credenciais, preços, prazos, políticas de reembolso ou dados que não estejam na entrada.",
  "Se os dados não permitirem concluir a causa, diga isso claramente e peça a informação que falta.",
  "Nunca peça a senha do proxy ao cliente.",
].join(" ");

/** Diagnóstico assistido: usa só dados técnicos do pedido do próprio cliente (sem credenciais). */
export const diagnoseProxyIssue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ subscriptionId: z.string().uuid(), message: z.string().trim().min(5).max(1500) })
      .strict()
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { data: sub } = await context.supabase
      .from("proxy_subscriptions")
      .select(
        "number,plan_snapshot,location,protocol,purpose_code,quantity,operational_quantity,devices,status,cycle_days,cycle_start,cycle_end,is_qa,sync_error,last_sync_at,created_at",
      )
      .eq("id", data.subscriptionId)
      .maybeSingle();
    if (!sub) throw new Error("Proxy não encontrada na sua conta.");

    const snap = (sub.plan_snapshot ?? {}) as {
      public_name?: string;
      product_kind?: string;
      config?: Record<string, unknown>;
    };
    const context_lines = [
      `Pedido: ${sub.number}`,
      `Produto: ${snap.public_name ?? "-"} (${snap.product_kind ?? "-"})`,
      `Status do pedido: ${sub.status}`,
      `Localização: ${sub.location ?? "-"}`,
      `Protocolo: ${sub.protocol ?? "-"}`,
      `Quantidade: ${sub.operational_quantity ?? 0} em operação de ${sub.quantity ?? 0}`,
      `Dispositivos autorizados: ${sub.devices ?? "-"}`,
      `Finalidade declarada: ${sub.purpose_code ?? "-"}`,
      `Ciclo: ${sub.cycle_start ?? "não iniciado"} até ${sub.cycle_end ?? "não iniciado"} (${sub.cycle_days ?? "-"} dias)`,
      `Pedido de teste (QA): ${sub.is_qa ? "sim" : "não"}`,
      `Última sincronização com fornecedor: ${sub.last_sync_at ?? "nunca"}${sub.sync_error ? " (com falha)" : ""}`,
      snap.config ? `Configuração: ${JSON.stringify(snap.config)}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("Diagnóstico indisponível: serviço de IA não configurado.");

    let response: Response;
    try {
      response = await fetch(GATEWAY, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "X-Lovable-AIG-SDK": "fetch",
        },
        body: JSON.stringify({
          model: MODEL,
          stream: true,
          store: false,
          reasoning: { effort: "low", summary: "auto" },
          include: ["reasoning.encrypted_content"],
          input: [
            { role: "system", content: SYSTEM },
            {
              role: "user",
              content: `Mensagem de erro relatada pelo cliente:\n${data.message}\n\nDados técnicos do pedido:\n${context_lines}`,
            },
          ],
        }),
      });
    } catch {
      throw new Error(
        "Não foi possível falar com o serviço de diagnóstico agora. Tente novamente em instantes.",
      );
    }

    if (!response.ok || !response.body) {
      if (response.status === 429)
        throw new Error("Muitas análises em sequência. Aguarde um instante e tente de novo.");
      if (response.status === 402)
        throw new Error(
          "O diagnóstico automático está temporariamente indisponível por falta de créditos de IA.",
        );
      if (response.status === 403)
        throw new Error("O diagnóstico automático não está liberado para esta conta no momento.");
      throw new Error(
        "O diagnóstico automático falhou. Tente novamente mais tarde ou abra um chamado no suporte.",
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        for (const line of frame.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const evt = JSON.parse(payload) as { type?: string; delta?: string };
            if (evt.type === "response.output_text.delta" && typeof evt.delta === "string")
              text += evt.delta;
          } catch {
            /* frame parcial ou evento sem JSON: ignorar */
          }
        }
      }
    }

    if (!text.trim())
      throw new Error("O diagnóstico não retornou uma resposta. Abra um chamado no suporte.");
    return { analysis: text.trim(), subscription: sub.number };
  });
