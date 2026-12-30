import { BRAZIL_COUNTRY, parseBalance, parseNumber, parseStatus, serviceCode } from "./domain";

export const GRIZZLY_URL = "https://api.grizzlysms.com/stubs/handler_api.php";
type ReadAction = "getBalance" | "getServicesList" | "getCountries" | "getPrices" | "getStatus";
export class GrizzlyError extends Error {
  constructor(
    public kind:
      | "configuration"
      | "authentication"
      | "balance"
      | "stock"
      | "region"
      | "timeout"
      | "http"
      | "response"
      | "blocked",
  ) {
    const messages = {
      configuration: "Fornecedor SMS ainda não configurado.",
      authentication: "Não foi possível autenticar o fornecedor.",
      balance: "Fornecedor sem saldo disponível.",
      stock: "Não há números disponíveis para este serviço.",
      region: "Serviço indisponível nesta região.",
      timeout:
        "Fornecedor não respondeu a tempo. Nenhuma nova compra será tentada automaticamente.",
      http: "Fornecedor temporariamente indisponível.",
      response: "Não foi possível validar a resposta do fornecedor.",
      blocked: "Compras reais de SMS ainda não estão liberadas.",
    };
    super(messages[kind]);
  }
}
export function safeProviderFailure(error: unknown) {
  // Never serialize upstream messages, URLs, headers or bodies into audit records.
  const kind = error instanceof GrizzlyError ? error.kind : "response";
  return { kind, message: new GrizzlyError(kind).message };
}
function providerError(body: string) {
  const code = body.trim();
  if (code === "BAD_KEY") throw new GrizzlyError("authentication");
  if (code === "NO_BALANCE") throw new GrizzlyError("balance");
  if (code === "NO_NUMBERS") throw new GrizzlyError("stock");
  if (code === "SERVICE_UNAVAILABLE_REGION") throw new GrizzlyError("region");
}
export async function grizzlyRead(
  action: ReadAction,
  params: { service?: string; id?: string } = {},
  fetcher: typeof fetch = fetch,
) {
  const key = process.env["GRIZZLY_SMS_API_KEY"];
  if (!key) throw new GrizzlyError("configuration");
  const url = new URL(GRIZZLY_URL);
  url.searchParams.set("api_key", key);
  url.searchParams.set("action", action);
  if (action === "getPrices") url.searchParams.set("country", BRAZIL_COUNTRY);
  if (params.service) url.searchParams.set("service", serviceCode.parse(params.service));
  if (params.id) {
    if (!/^[0-9]{1,30}$/.test(params.id)) throw new GrizzlyError("response");
    url.searchParams.set("id", params.id);
  }
  let response: Response;
  try {
    response = await fetcher(url, {
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
      headers: { Accept: "application/json, text/plain" },
    });
  } catch {
    throw new GrizzlyError("timeout");
  }
  if (!response.ok) throw new GrizzlyError("http");
  let body: string;
  try {
    body = await response.text();
  } catch {
    throw new GrizzlyError("response");
  }
  if (body.length > 1_000_000) throw new GrizzlyError("response");
  providerError(body);
  return body;
}
export async function supplierBalance() {
  return parseBalance(await grizzlyRead("getBalance"));
}
export async function supplierStatus(id: string) {
  return parseStatus(await grizzlyRead("getStatus", { id }));
}
// Acquisition/cancellation intentionally cannot call the supplier yet. Financial reservation
// compatibility with ALL existing wallet writers and verified refund policy must be authorized first.
export async function acquireNumber(
  _service: string,
  _maxPriceUsd: number,
): Promise<ReturnType<typeof parseNumber>> {
  throw new GrizzlyError("blocked");
}
export async function cancelNumber(_providerId: string): Promise<never> {
  throw new GrizzlyError("blocked");
}
