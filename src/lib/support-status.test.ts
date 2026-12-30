import { describe, expect, it } from "vitest";
import { SUPPORT_STATUSES, storedSupportStatus, supportStatusPatch } from "./support-status";
describe("Support completion matches hosted statuses", () => {
  it("concluding support stores closed instead of invalid resolved", () => {
    expect(supportStatusPatch("resolved", "2026-10-30T00:00:00Z")).toEqual({
      status: "closed",
      closed_at: "2026-10-30T00:00:00Z",
    });
  });
  it("analysis stores in_progress instead of invalid pending", () => {
    expect(storedSupportStatus("pending")).toBe("in_progress");
  });
  it("reopening clears the previous closure timestamp", () => {
    expect(supportStatusPatch("open", "2026-10-30T00:00:00Z")).toEqual({
      status: "open",
      closed_at: null,
    });
  });
  it("uses exactly the database supported states", () => {
    expect(SUPPORT_STATUSES).toEqual(["open", "in_progress", "waiting_customer", "closed"]);
  });
});
