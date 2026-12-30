import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, createHmac } from "node:crypto";

const state = vi.hoisted(() => ({
  expire: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  admin: vi.fn(),
  config: {} as Record<string, unknown>,
  writes: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b = { middleware: () => b, inputValidator: () => b, handler: (fn: unknown) => fn };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/section-visibility.functions", () => ({ requireContentAdmin: vi.fn() }));
vi.mock("@/lib/request-ip", () => ({ requestIp: async () => null }));
vi.mock("@/lib/asaas-sandbox.server", () => ({ expireAsaasSandboxOrders: state.expire }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: state.rpc, from: state.from },
}));
import { Route as cron } from "@/routes/api/public/cron/asaas-sandbox-expire";
import { Route as notion } from "@/routes/api/public/notion-webhook";
import { activateNotionWebhook, prepareNotionWebhook } from "./notion-sync.functions";
import {
  productImagePath,
  removedImagePaths,
  revokeRemovedProductImages,
} from "./product-image-revocation.server";

const post = (route: any, request: Request) => route.options.server.handlers.POST({ request });
beforeEach(() => {
  vi.stubEnv("LOVABLE_CRON_SECRET", "isolated-cron-token");
  state.expire.mockReset().mockResolvedValue([]);
  state.rpc.mockReset().mockResolvedValue({ error: null });
  state.config = { pending_token: "untrusted-legacy-token" };
  state.writes.mockReset();
  state.from.mockReset().mockImplementation(() => {
    const b: any = {
      select: () => b,
      eq: () => b,
      maybeSingle: async () => ({ data: { value: state.config }, error: null }),
      upsert: async (row: any) => {
        state.writes(row);
        return { error: null };
      },
      insert: async (row: any) => {
        state.writes(row);
        return { error: null };
      },
      update: (row: any) => {
        state.writes(row);
        return b;
      },
      then: (resolve: any) => resolve({ data: [{ key: "notion_webhook" }], error: null }),
    };
    return b;
  });
});
afterEach(() => vi.unstubAllEnvs());
describe("sandbox cleanup authentication", () => {
  it.each([undefined, "Bearer wrong"])(
    "rejects missing/invalid credential before cleanup (%s)",
    async (authorization) => {
      const response = await post(
        cron,
        new Request("http://localhost", {
          method: "POST",
          headers: authorization ? { authorization } : {},
        }),
      );
      expect(response.status).toBe(401);
      expect(state.expire).not.toHaveBeenCalled();
      expect(state.rpc).not.toHaveBeenCalled();
    },
  );
  it("authorized callback invokes only bounded sandbox cleanup", async () => {
    expect(
      (
        await post(
          cron,
          new Request("http://localhost", {
            method: "POST",
            headers: { authorization: "Bearer isolated-cron-token" },
          }),
        )
      ).status,
    ).toBe(200);
    expect(state.expire).toHaveBeenCalledExactlyOnceWith(10);
    expect(state.rpc).toHaveBeenCalledExactlyOnceWith("asaas_sbx_expiry_disarm_if_drained");
  });
  it("missing server credential also blocks every cleanup", async () => {
    vi.stubEnv("LOVABLE_CRON_SECRET", "");
    expect((await post(cron, new Request("http://localhost", { method: "POST" }))).status).toBe(
      500,
    );
    expect(state.expire).not.toHaveBeenCalled();
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
describe("Notion configuration", () => {
  it("Super Admin issues a hashed one-shot authorization valid for 15 minutes", async () => {
    const context = {
      userId: "isolated",
      supabase: { rpc: async () => ({ data: true, error: null }) },
    };
    const start = Date.now();
    const result = await (prepareNotionWebhook as any)({ context });
    expect(Date.parse(result.expiresAt) - start).toBeGreaterThanOrEqual(15 * 60 * 1000);
    expect(Date.parse(result.expiresAt) - start).toBeLessThan(15 * 60 * 1000 + 1000);
    const nonce = new URLSearchParams(result.setupQuery).get("setup");
    expect(state.writes.mock.calls[0]?.[0].value.setup_nonce_hash).toBe(
      createHash("sha256")
        .update(nonce ?? "")
        .digest("hex"),
    );
  });
  it.each(["wrong", "expired", "valid"])(
    "setup authorization is checked and consumed (%s)",
    async (kind) => {
      const nonce = "isolated-setup-nonce";
      state.config = {
        setup_nonce_hash: createHash("sha256").update(nonce).digest("hex"),
        setup_expires_at: new Date(Date.now() + (kind === "expired" ? -1000 : 60000)).toISOString(),
      };
      const r = await post(
        notion,
        new Request(`http://localhost?setup=${kind === "wrong" ? "wrong" : nonce}`, {
          method: "POST",
          body: JSON.stringify({ verification_token: "confirmed-notion-token" }),
        }),
      );
      expect(r.status).toBe(kind === "valid" ? 200 : 401);
      if (kind === "valid")
        expect(state.writes.mock.calls[0]?.[0].value).toMatchObject({
          pending_verified: true,
          setup_nonce_hash: null,
        });
      else expect(state.writes).not.toHaveBeenCalled();
    },
  );
  it("unsigned verification cannot read or overwrite pending configuration", async () => {
    const r = await post(
      notion,
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ verification_token: "attacker-token" }),
      }),
    );
    expect(r.status).toBe(401);
    expect(state.from).not.toHaveBeenCalled();
    expect(state.writes).not.toHaveBeenCalled();
  });
  it("signed unrelated event still verifies using the active token", async () => {
    state.config = { active_token: "isolated-notion-token" };
    const raw = JSON.stringify({ id: "isolated-event", entity: { id: "unrelated" } });
    const signature =
      "sha256=" + createHmac("sha256", "isolated-notion-token").update(raw).digest("hex");
    const r = await post(
      notion,
      new Request("http://localhost", {
        method: "POST",
        body: raw,
        headers: { "x-notion-signature": signature },
      }),
    );
    expect(await r.json()).toEqual({ ok: true, ignored: "outra base" });
  });
  it("non Super Admin cannot configure token", async () => {
    const context = {
      userId: "isolated",
      supabase: { rpc: async () => ({ data: false, error: null }) },
    };
    await expect(
      (activateNotionWebhook as any)({ context, data: { token: "confirmed-notion-token" } }),
    ).rejects.toThrow("Apenas Super Admin");
    expect(state.from).not.toHaveBeenCalled();
  });
  it("Super Admin cannot activate an untrusted legacy token", async () => {
    const context = {
      userId: "isolated",
      supabase: { rpc: async () => ({ data: true, error: null }) },
    };
    await expect(
      (activateNotionWebhook as any)({ context, data: { token: "untrusted-legacy-token" } }),
    ).rejects.toThrow("Token não verificado");
    expect(state.writes).not.toHaveBeenCalled();
  });
  it("Super Admin can activate a token received by authorized verification", async () => {
    state.config = { pending_token: "confirmed-notion-token", pending_verified: true };
    const context = {
      userId: "isolated",
      supabase: { rpc: async () => ({ data: true, error: null }) },
    };
    await (activateNotionWebhook as any)({ context, data: { token: "confirmed-notion-token" } });
    expect(state.writes.mock.calls[0]?.[0]).toMatchObject({
      is_public: false,
      value: { active_token: "confirmed-notion-token", pending_token: null },
    });
  });
  it("an active Notion connection is never replaced", async () => {
    state.config = {
      active_token: "active-token",
      pending_verified: true,
      pending_token: "new-token",
    };
    const context = {
      userId: "isolated",
      supabase: { rpc: async () => ({ data: true, error: null }) },
    };
    await expect(
      (activateNotionWebhook as any)({ context, data: { token: "new-token" } }),
    ).rejects.toThrow("não será substituído");
    expect(state.writes).not.toHaveBeenCalled();
  });
});
describe("removed photo revocation", () => {
  const origin = "https://storage.example.test";
  const path = "products/00000000-0000-4000-8000-000000000001.jpg";
  const url = `${origin}/storage/v1/object/sign/product-images/${path}?token=fictional`;
  const db = (rows: unknown[] = [], error: unknown = null) => {
    const remove = vi.fn().mockResolvedValue({ error });
    const from = vi.fn(() => {
      const b: any = {
        select: () => b,
        neq: () => b,
        range: async () => ({ data: rows, error: null }),
      };
      return b;
    });
    return { client: { from, storage: { from: () => ({ remove }) } } as any, remove };
  };
  it("revokes the stored object so every old signed link loses its target", async () => {
    const mock = db();
    await revokeRemovedProductImages(mock.client, 1, [url], [], origin);
    expect(mock.remove).toHaveBeenCalledExactlyOnceWith([path]);
  });
  it("keeps retained images even if the signed token changes", () => {
    expect(removedImagePaths([url], [url + "2"], origin)).toEqual([]);
  });
  it("cannot delete objects from external origins, other buckets or traversal paths", () => {
    expect(productImagePath(url.replace(origin, "https://attacker.test"), origin)).toBeNull();
    expect(productImagePath(url.replace("product-images", "wallet-receipts"), origin)).toBeNull();
    expect(productImagePath(url.replace(path, "products/%2e%2e/secrets.jpg"), origin)).toBeNull();
  });
  it("storage failure refuses to report successful removal", async () => {
    const mock = db([], { message: "offline" });
    await expect(revokeRemovedProductImages(mock.client, 1, [url], [], origin)).rejects.toThrow(
      "Não foi possível revogar",
    );
  });
  it("shared photos block removal rather than breaking another product", async () => {
    const mock = db([{ id: 2, gallery: [url] }]);
    await expect(revokeRemovedProductImages(mock.client, 1, [url], [], origin)).rejects.toThrow(
      "Foto compartilhada",
    );
    expect(mock.remove).not.toHaveBeenCalled();
  });
});
