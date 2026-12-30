/** Defaults for optional fields whose hosted columns do not accept null. */
const DEFAULTS: Record<string, Record<string, unknown>> = {
  partners: { benefits: [], faq: [], tutorial_videos: [], status: "draft", sort_order: 0 },
  coupons: { description: "", minimum_order_cents: 0, max_uses_per_user: 1 },
  wallet_bonus_campaigns: {
    description: "",
    terms: "",
    minimum_deposit_cents: 0,
    fixed_bonus_cents: 0,
    bonus_basis_points: 0,
  },
  benefit_tiers: { description: "", color_token: "brand", sort_order: 0 },
  benefit_milestones: { sort_order: 0 },
};

export function normalizeAdminRecordDefaults(table: string, row: Record<string, unknown>) {
  const result = { ...row };
  for (const [key, fallback] of Object.entries(DEFAULTS[table] ?? {})) {
    if (key in result && result[key] == null) result[key] = fallback;
  }
  return result;
}
