import { describe, expect, it } from "vitest";
import { allowedSignupEmail, normalizeSignupPhone, verifiedPhone } from "./signup-security";
describe("signup defensive policy", () => {
  it.each(["x@gmail.com", "x@OUTLOOK.com", "x@icloud.com"])("allows %s", (email) =>
    expect(allowedSignupEmail(email)).toBe(true),
  );
  it.each([
    "x@mailinator.com",
    "x@googlemail.com",
    "x@gmail.com.evil.invalid",
    "x@sub.gmail.com",
    "x@icloud.com@evil.invalid",
    "x@proton.me",
    "x@outlook.com.",
  ])("rejects %s", (email) => expect(allowedSignupEmail(email)).toBe(false));
  it("normalizes Brazilian mobile format", () =>
    expect(normalizeSignupPhone("(11) 99999-9999")).toBe("+5511999999999"));
  it("rejects invalid numbers", () => {
    expect(normalizeSignupPhone("123")).toBeNull();
    expect(normalizeSignupPhone("abc 11999999999")).toBeNull();
  });
  it("trusts provider-confirmed phone only", () => {
    expect(verifiedPhone({ phone: "5511999999999" })).toBe(false);
    expect(
      verifiedPhone({ phone: "5511999999999", phone_confirmed_at: "2026-01-01T00:00:00Z" }),
    ).toBe(true);
    expect(verifiedPhone({ phone: "", phone_confirmed_at: "2026-01-01T00:00:00Z" })).toBe(false);
  });
});
