import { describe, expect, it } from "vitest";
import { normalizeAdminRecordDefaults } from "./admin-record-defaults";

describe("optional Admin record fields", () => {
  it("keeps empty partner lists as arrays", () => {
    expect(
      normalizeAdminRecordDefaults("partners", {
        benefits: null,
        faq: null,
        tutorial_videos: null,
      }),
    ).toEqual({ benefits: [], faq: [], tutorial_videos: [] });
  });
  it("allows a coupon without optional description or per-user limit", () => {
    expect(
      normalizeAdminRecordDefaults("coupons", {
        description: null,
        minimum_order_cents: null,
        max_uses_per_user: null,
      }),
    ).toEqual({ description: "", minimum_order_cents: 0, max_uses_per_user: 1 });
  });
  it("keeps optional bonus values at zero", () => {
    expect(
      normalizeAdminRecordDefaults("wallet_bonus_campaigns", {
        description: null,
        terms: null,
        bonus_basis_points: null,
        fixed_bonus_cents: null,
        minimum_deposit_cents: null,
      }),
    ).toEqual({
      description: "",
      terms: "",
      bonus_basis_points: 0,
      fixed_bonus_cents: 0,
      minimum_deposit_cents: 0,
    });
  });
  it("keeps the default tier color and description", () => {
    expect(
      normalizeAdminRecordDefaults("benefit_tiers", {
        description: null,
        color_token: null,
        sort_order: null,
      }),
    ).toEqual({ description: "", color_token: "brand", sort_order: 0 });
  });
  it("keeps an optional milestone order at zero without inventing a reward", () => {
    expect(
      normalizeAdminRecordDefaults("benefit_milestones", {
        sort_order: null,
        reward_description: null,
      }),
    ).toEqual({ sort_order: 0, reward_description: null });
  });
  it("preserves provided values and nullable optional fields", () => {
    expect(
      normalizeAdminRecordDefaults("coupons", {
        description: "Real",
        max_uses_per_user: 3,
        expires_at: null,
      }),
    ).toEqual({ description: "Real", max_uses_per_user: 3, expires_at: null });
  });
  it("never supplies missing required fields or changes unknown tables", () => {
    expect(normalizeAdminRecordDefaults("partners", { name: null })).toEqual({ name: null });
    expect(normalizeAdminRecordDefaults("unknown", { description: null })).toEqual({
      description: null,
    });
  });
});
