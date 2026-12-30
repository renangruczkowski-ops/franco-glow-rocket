import { describe, expect, it } from "vitest";
import { checkRevoke } from "./role-rules";

const actor = "11111111-1111-1111-1111-111111111111";
const other = "22222222-2222-2222-2222-222222222222";

describe("remoção de funções administrativas", () => {
  it("bloqueia remover o último super administrador", () => {
    expect(
      checkRevoke({
        targetRole: "super_admin",
        targetUserId: other,
        actorUserId: actor,
        superAdminCount: 1,
      }),
    ).toEqual({ allowed: false, reason: "last_super_admin" });
  });

  it("permite remover um super administrador quando existe outro", () => {
    expect(
      checkRevoke({
        targetRole: "super_admin",
        targetUserId: other,
        actorUserId: actor,
        superAdminCount: 2,
      }),
    ).toEqual({ allowed: true });
  });

  it("bloqueia remover a própria função", () => {
    expect(
      checkRevoke({
        targetRole: "admin",
        targetUserId: actor,
        actorUserId: actor,
        superAdminCount: 3,
      }),
    ).toEqual({ allowed: false, reason: "self_revoke" });
  });

  it("permite remover função comum de outra conta", () => {
    expect(
      checkRevoke({
        targetRole: "support_agent",
        targetUserId: other,
        actorUserId: actor,
        superAdminCount: 2,
      }),
    ).toEqual({ allowed: true });
  });
});
