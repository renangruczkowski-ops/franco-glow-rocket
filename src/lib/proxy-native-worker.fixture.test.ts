// Each invocation is an independent OS process and module graph.
import net from "node:net";
import http from "node:http";
import https from "node:https";
import { expect, it, vi } from "vitest";
import { nativeSql, nativeClient } from "./proxy-native-client.fixture";
const mocked = vi.hoisted(() => ({ create: vi.fn(), payment: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/lib/asaas-production.server", () => ({
  asaasProd: { getPayment: mocked.payment },
  asaasProductionStatus: () => ({ configured: false, chargesEnabled: false }),
}));
vi.mock("@/lib/asaas-controlled-test.server", () => ({
  mayProcessAsaasControlledTest: async () => true,
}));
vi.mock("@/lib/proxybr-orders.server", () => ({
  proxyBrOrdersFromEnv: async () => ({ createOrder: mocked.create }),
}));
import { Route } from "@/routes/api/public/webhooks/asaas";
import { recoverSupplierDelivery } from "./proxy-sync.server";
import { parseOrderResponse } from "./proxybr-orders";
import { setIsolatedClient } from "./proxy-isolated-client.fixture";
const SUB = "00000000-0000-4000-8000-000000000101";
const response = () => ({
  data: {
    uuid: "supplier-native-order-0001",
    status: "active",
    proxies: Array.from({ length: 10 }, (_, i) => ({
      short_id: `native-${i + 1}`,
      ip: `2001:db8::${i + 1}`,
      port: 8080,
      username: "ficticio",
      password: "ficticio",
      status: "active",
    })),
  },
});

it("instância independente sobre PostgreSQL compartilhado", async () => {
  const mode = process.env["PROXY_NATIVE_MODE"];
  const id = process.env["PROXY_NATIVE_ID"];
  if (!mode || !id) throw new Error("Use the coordinator; never run worker alone");
  let blocked = 0;
  const forbid = () => {
    blocked++;
    throw new Error("External network blocked");
  };
  vi.stubGlobal("fetch", forbid);
  vi.spyOn(http, "request").mockImplementation(forbid);
  vi.spyOn(https, "request").mockImplementation(forbid);
  const connect = net.Socket.prototype.connect;
  vi.spyOn(net.Socket.prototype, "connect").mockImplementation(function (
    this: net.Socket,
    ...args: unknown[]
  ) {
    const opts = args[0] as string | { path?: string };
    const path = typeof opts === "string" ? opts : opts?.path;
    if (path !== "/tmp/proxy-native/socket/.s.PGSQL.55439") return forbid();
    return Reflect.apply(connect, this, args);
  } as typeof connect);
  for (const [k, v] of Object.entries({
    ASAAS_WEBHOOK_TOKEN: "ficticio",
    ASAAS_ENVIRONMENT: "production",
    ASAAS_CHARGES_ENABLED: "false",
    PROXYBR_MUTATIONS_ENABLED: "true",
    PROXY_CREDENTIALS_KEY: "native-isolated-fictitious-key-at-least-32-characters",
  }))
    vi.stubEnv(k, v);
  const sql = nativeSql();
  try {
    const db = nativeClient(sql, async (fn) => {
      if (mode === "interrupt" && fn === "proxy_delivery_remember") {
        await sql`INSERT INTO native_evidence(kind,worker,pid) VALUES('interrupted',${id},${process.pid})`;
        process.kill(process.pid, "SIGKILL"); // Operation linked durably; no credential commit yet.
      }
      if (mode === "lost-response" && fn === "proxy_delivery_commit")
        throw new Error("Fictitious lost commit response");
    });
    setIsolatedClient(db);
    mocked.payment.mockResolvedValue({
      id: "pay_native",
      status: "RECEIVED",
      value: 139,
      externalReference: `proxy:${SUB}`,
    });
    mocked.create.mockImplementation(async () => {
      await sql`INSERT INTO native_evidence(kind,worker,pid) VALUES('purchase',${id},${process.pid})`;
      return parseOrderResponse(response());
    });
    await sql`INSERT INTO native_barrier(worker,pid) VALUES(${id},${process.pid})`;
    const deadline = Date.now() + 15000;
    while (Number((await sql`SELECT count(*) AS n FROM native_barrier`)[0]?.["n"]) < 2) {
      if (Date.now() > deadline) throw new Error("Barrier timeout");
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    if (["recover", "recover-fail"].includes(mode)) {
      const get = async (uuid: string) => {
        expect(uuid).toBe("supplier-native-order-0001");
        await sql`INSERT INTO native_evidence(kind,worker,pid) VALUES('get',${id},${process.pid})`;
        if (mode === "recover-fail") throw new Error("Fictitious uncertain GET");
        return response();
      };
      const action = recoverSupplierDelivery(
        db as unknown as Parameters<typeof recoverSupplierDelivery>[0],
        SUB,
        get,
      );
      if (mode === "recover-fail") await expect(action).rejects.toBeTruthy();
      else await action;
    } else {
      const route = Route as unknown as {
        options: { server: { handlers: { POST: (r: { request: Request }) => Promise<Response> } } };
      };
      const result = await route.options.server.handlers.POST({
        request: new Request("http://isolated.invalid/webhook", {
          method: "POST",
          headers: { "asaas-access-token": "ficticio" },
          body: JSON.stringify({
            id: mode === "same-event" ? "same-event" : `event-${id}`,
            event: "PAYMENT_RECEIVED",
            payment: { id: "pay_native" },
          }),
        }),
      });
      expect(result.status).toBe(200);
    }
    expect(blocked).toBe(0);
    await sql`INSERT INTO native_evidence(kind,worker,pid) VALUES('network-zero',${id},${process.pid})`;
  } finally {
    await sql.end();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
