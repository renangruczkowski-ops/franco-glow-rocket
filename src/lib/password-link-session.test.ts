import { describe, expect, it } from "vitest";
import { hasPasswordLinkSession } from "./password-link-session";

describe("password email session evidence", () => {
  it.each(["otp", "invite", "recovery"])(
    "recognizes Auth's %s email method after the URL is consumed",
    (method) => {
      const access_token = `test.${btoa(JSON.stringify({ amr: [{ method }] }))}.test`;
      expect(hasPasswordLinkSession({ access_token })).toBe(true);
    },
  );
  it.each(["password", "oauth", "totp"])("does not treat %s as a password email", (method) => {
    expect(
      hasPasswordLinkSession({
        access_token: `test.${btoa(JSON.stringify({ amr: [{ method }] }))}.test`,
      }),
    ).toBe(false);
  });
  it("fails closed without readable email evidence", () => {
    for (const access_token of [
      "invalid",
      "test.!.test",
      `test.${btoa(JSON.stringify({ amr: {} }))}.test`,
    ])
      expect(hasPasswordLinkSession({ access_token })).toBe(false);
    expect(hasPasswordLinkSession(null)).toBe(false);
  });
});
