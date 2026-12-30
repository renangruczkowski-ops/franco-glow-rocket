import { describe, expect, it } from "vitest";
import { mayPreviewProxy } from "./proxy-preview-access";

describe("acesso à prévia Proxy", () => {
  it("só libera uma conta QA ativa", () => {
    expect(mayPreviewProxy({ is_qa_account: true, account_status: "active" })).toBe(true);
  });
  it("não libera visitante, cliente comum ou perfil sem marcação QA", () => {
    expect(mayPreviewProxy(null)).toBe(false);
    expect(mayPreviewProxy({ is_qa_account: false, account_status: "active" })).toBe(false);
    expect(mayPreviewProxy({ is_qa_account: null, account_status: "active" })).toBe(false);
  });
  it("não libera QA suspenso ou bloqueado", () => {
    expect(mayPreviewProxy({ is_qa_account: true, account_status: "blocked" })).toBe(false);
    expect(mayPreviewProxy({ is_qa_account: true, account_status: null })).toBe(false);
  });
});
import { decideProxyPreview } from "@/lib/proxy-preview-access";
describe("decideProxyPreview", () => {
  const active = { is_qa_account: false, account_status: "active" };
  it("Admin com permissão de Proxy e Super Admin veem prévia administrativa", () => {
    expect(
      decideProxyPreview({ profile: active, roles: ["admin"], permissions: ["catalog:read"] }),
    ).toBe("admin");
    expect(decideProxyPreview({ profile: active, roles: ["super_admin"], permissions: [] })).toBe(
      "admin",
    );
    expect(
      decideProxyPreview({ profile: active, roles: ["super_admin", "customer"], permissions: [] }),
    ).toBe("admin");
  });
  it("QA ativo mantém modo QA (único que registra)", () => {
    expect(
      decideProxyPreview({
        profile: { is_qa_account: true, account_status: "active" },
        roles: [],
        permissions: [],
      }),
    ).toBe("qa");
  });
  it("visitante, cliente comum, suporte sem permissão e conta inativa ficam bloqueados", () => {
    expect(decideProxyPreview({ profile: null, roles: [], permissions: [] })).toBeNull();
    expect(decideProxyPreview({ profile: active, roles: [], permissions: [] })).toBeNull();
    expect(
      decideProxyPreview({
        profile: active,
        roles: ["support_agent"],
        permissions: ["customers:read"],
      }),
    ).toBeNull();
    expect(
      decideProxyPreview({
        profile: { is_qa_account: false, account_status: "blocked" },
        roles: ["super_admin"],
        permissions: [],
      }),
    ).toBeNull();
    expect(
      decideProxyPreview({ profile: active, roles: [], permissions: ["catalog:read"] }),
    ).toBeNull();
  });
});
