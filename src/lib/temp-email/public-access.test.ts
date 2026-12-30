import { describe, expect, it } from "vitest";
import { ownsTemporaryAddress, publicTempEmailEnabled } from "./public-access";

describe("visitor mailbox access", () => {
  it("releases the workspace to every visitor, in preview and in production", () => {
    expect(publicTempEmailEnabled).toBe(true);
  });
  it("allows only the cookie-owned address, not another visitor or missing session", () => {
    expect(ownsTemporaryAddress("alice@mail.test", "alice@mail.test")).toBe(true);
    expect(ownsTemporaryAddress("alice@mail.test", "bob@mail.test")).toBe(false);
    expect(ownsTemporaryAddress(undefined, "alice@mail.test")).toBe(false);
  });
});
