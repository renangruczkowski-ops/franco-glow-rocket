import { describe, expect, it } from "vitest";
import { hasNewMessage } from "./new-message";

describe("new inbox sound", () => {
  it("does not notify existing messages on opening a mailbox", () => {
    expect(hasNewMessage(null, [{ id: "old" }])).toBe(false);
  });
  it("notifies a new ID even when the message count stays equal", () => {
    expect(hasNewMessage(new Set(["old"]), [{ id: "new" }])).toBe(true);
  });
  it("does not notify a repeated read", () => {
    expect(hasNewMessage(new Set(["same"]), [{ id: "same" }])).toBe(false);
  });
});
