import { describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({
  createMiddleware: () => ({
    server: (h: unknown) => h,
    client: () => ({ server: (h: unknown) => h }),
  }),
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: vi.fn(),
  setResponseHeader: vi.fn(),
}));
import { storefrontViewRequests } from "./storefront-view.middleware";
const run = storefrontViewRequests as unknown as (input: {
  request: Request;
  next: () => unknown;
}) => Promise<Response | undefined>;
describe("server rejects preview writes before any handler", () => {
  for (const method of ["POST", "PATCH", "DELETE", "PUT"])
    it(`rejects direct ${method} with no UI and no view header`, async () => {
      const next = vi.fn();
      const response = await run({
        request: new Request("https://franco.test/api/direct", {
          method,
          headers: { referer: "https://franco.test/loja?francoView=test-customer" },
        }),
        next,
      });
      expect(response?.status).toBe(403);
      expect(next).not.toHaveBeenCalled();
    });
  it("preserves ordinary customer's POST behavior", async () => {
    const next = vi.fn();
    await run({ request: new Request("https://franco.test/api/direct", { method: "POST" }), next });
    expect(next).toHaveBeenCalledOnce();
  });
});
