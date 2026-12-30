// Chamada ao Lovable AI Gateway (Responses, streaming) — só servidor.
const GATEWAY = "https://ai.gateway.lovable.dev/v1/responses";
export const AI_MODEL = "openai/gpt-6-astra";

export async function streamResponseText(
  body: Record<string, unknown>,
  label: string,
): Promise<string> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new Error(`${label} indisponível: serviço de IA não configurado.`);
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
        model: AI_MODEL,
        stream: true,
        store: false,
        reasoning: { effort: "low", summary: "auto" },
        include: ["reasoning.encrypted_content"],
        ...body,
      }),
    });
  } catch {
    throw new Error(
      `Não foi possível falar com o serviço de ${label.toLowerCase()} agora. Tente novamente em instantes.`,
    );
  }
  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => "");
    console.error(`AI gateway ${response.status}: ${detail.slice(0, 500)}`);
    if (response.status === 429)
      throw new Error("Muitas solicitações em sequência. Aguarde um instante e tente de novo.");
    if (response.status === 402)
      throw new Error(`${label} temporariamente indisponível por falta de créditos de IA.`);
    if (response.status === 403) throw new Error(`${label} não está liberado no momento.`);
    throw new Error(`${label} falhou. Tente novamente mais tarde ou fale com o suporte.`);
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
    for (const frame of frames)
      for (const line of frame.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const evt = JSON.parse(payload) as { type?: string; delta?: string };
          if (evt.type === "response.output_text.delta" && typeof evt.delta === "string")
            text += evt.delta;
        } catch {
          /* frame parcial */
        }
      }
  }
  return text.trim();
}
