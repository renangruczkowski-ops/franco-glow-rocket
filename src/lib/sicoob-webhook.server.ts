import { timingSafeEqual } from "crypto";
import { z } from "zod";

const body = z.object({
  pix: z
    .array(
      z
        .object({
          txid: z
            .string()
            .regex(/^[A-Za-z0-9]{26,35}$/)
            .optional(),
        })
        .passthrough(),
    )
    .max(50),
});

function tokenOk(received: string | null, expected: string) {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Aviso de PIX do Sicoob. O Sicoob acrescenta "/pix" ao FINAL da URL cadastrada — inclusive
 * depois da query (?t=TOKEN/pix). Por isso aceitamos o token com ou sem o sufixo "/pix".
 * O corpo nunca libera nada: cada txid é relido no Sicoob antes de confirmar.
 */
export async function handleSicoobWebhook(request: Request) {
  const expected = process.env["SICOOB_WEBHOOK_TOKEN"];
  if (!expected) return new Response("Webhook não configurado", { status: 503 });
  const raw_t = new URL(request.url).searchParams.get("t");
  const t = raw_t?.endsWith("/pix") ? raw_t.slice(0, -4) : raw_t;
  if (!tokenOk(t, expected)) return new Response("Unauthorized", { status: 401 });
  const raw = await request.text();
  if (raw.length > 64_000) return new Response("Payload muito grande", { status: 413 });
  let parsed: z.infer<typeof body>;
  try {
    parsed = body.parse(JSON.parse(raw));
  } catch {
    return new Response("Corpo inválido", { status: 400 });
  }
  const { applySicoobCob } = await import("@/lib/sicoob.server");
  const txids = [...new Set(parsed.pix.map((p) => p.txid).filter((x): x is string => Boolean(x)))];
  console.log("sicoob webhook recebido", txids.length, "txid(s)");
  let failed = false;
  for (const txid of txids) {
    try {
      await applySicoobCob(txid, "webhook");
    } catch (e) {
      failed = true;
      console.error("sicoob webhook", txid.slice(0, 6), e instanceof Error ? e.message : "erro");
    }
  }
  if (failed)
    return new Response("Não foi possível processar o aviso. Tente novamente.", { status: 503 });
  return new Response("ok");
}
