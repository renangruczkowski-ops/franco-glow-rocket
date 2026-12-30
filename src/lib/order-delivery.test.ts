import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ results: [] as unknown[], from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mock.from, rpc: mock.rpc },
}));
import { readOrderDeliveries } from "./order-delivery.server";
function fixture(quantity = 1, environment = "sandbox"): unknown[] {
  const units = Array.from({ length: quantity }, (_, i) => ({
    id: `unit-${i}`,
    product_id: 1,
    status: "sold",
    sold_order_item_id: "item",
    inventory_batches: { environment: "sandbox" },
  }));
  const payload =
    quantity === 1
      ? { credencial: "FICTICIO" }
      : { value: "FICTICIO 1\nFICTICIO 2", units: units.map(() => ({ value: "FICTICIO" })) };
  return [
    {
      data: {
        id: "order",
        user_id: "owner",
        status: "delivered",
        payment_status: "confirmed",
        environment,
      },
      error: null,
    },
    {
      data: [
        {
          id: "item",
          product_id: 1,
          quantity,
          product_name: "Digital",
          products: { delivery_type: "digital_stock" },
        },
      ],
      error: null,
    },
    {
      data: [
        {
          id: "delivery",
          order_item_id: "item",
          status: "delivered",
          environment,
          secure_payload: payload,
          inventory_item_id: "unit-0",
          inventory_items: units[0],
        },
      ],
      error: null,
    },
    { data: units, error: null },
  ];
}
beforeEach(() => {
  mock.rpc.mockReset().mockResolvedValue({ data: "delivered", error: null });
  mock.from.mockReset().mockImplementation(() => {
    const result = mock.results.shift();
    const chain = {
      select: () => chain,
      eq: () => chain,
      like: () => chain,
      in: () => Promise.resolve(result),
      maybeSingle: () => Promise.resolve(result),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
    };
    return chain;
  });
});
describe("shared owner-authorized deliveries", () => {
  it.each([1, 3])("retries confirmed Sicoob and rereads %i units as owner", async (quantity) => {
    const values = fixture(quantity);
    values[0] = {
      data: {
        id: "order",
        user_id: "owner",
        status: "awaiting_delivery",
        payment_status: "confirmed",
        environment: "sandbox",
      },
      error: null,
    };
    const units = Array.from({ length: quantity }, (_, i) => ({
      inventory_item_id: `unit-${i}`,
      value: `FICTICIO ${i + 1}`,
    }));
    const delivery = values[2] as { data: Array<{ secure_payload: unknown }> };
    if (delivery.data[0])
      delivery.data[0].secure_payload = { value: units.map((u) => u.value).join("\n\n"), units };
    values.splice(1, 0, { data: { external_reference: "sicoob:isolated" }, error: null });
    mock.results = values;
    const result = await readOrderDeliveries("order", "owner");
    expect(mock.rpc).toHaveBeenCalledWith("sicoob_retry_digital_delivery_service", {
      p_order_id: "order",
      p_reference: "sicoob:isolated",
    });
    expect(result.items[0]?.status).toBe("delivered");
    expect(result.items[0]?.value).toBe(units.map((u) => u.value).join("\n\n"));
    mock.results = fixture();
    await readOrderDeliveries("order", "other");
    expect(mock.rpc).toHaveBeenCalledTimes(1);
  });
  it("reads original legacy content again after refresh", async () => {
    mock.results = fixture();
    const first = await readOrderDeliveries("order", "owner");
    mock.results = fixture();
    expect(await readOrderDeliveries("order", "owner")).toEqual(first);
    expect(first.items[0]?.value).toBe("FICTICIO");
  });
  it("blocks a different owner before reading content", async () => {
    mock.results = fixture();
    expect(await readOrderDeliveries("order", "other")).toEqual({ allowed: false, items: [] });
    expect(mock.from).toHaveBeenCalledTimes(1);
  });
  it("returns all units of a multi-unit delivery", async () => {
    mock.results = fixture(2);
    expect((await readOrderDeliveries("order", "owner")).items[0]?.status).toBe("delivered");
  });
  it("never exposes cross-environment inventory", async () => {
    mock.results = fixture(1, "production");
    const result = await readOrderDeliveries("order", "owner");
    expect(result.items[0]?.value).toBeNull();
    expect(result.items[0]?.status).toBe("awaiting_delivery");
  });
  it("keeps incomplete quantity pending", async () => {
    const values = fixture(2);
    values[3] = { data: [], error: null };
    mock.results = values;
    expect((await readOrderDeliveries("order", "owner")).items[0]?.value).toBeNull();
  });
  it.each(["cancelled", "refunded", "charged_back"])(
    "does not expose content on a %s order",
    async (status) => {
      const values = fixture();
      values[0] = {
        data: {
          id: "order",
          user_id: "owner",
          status,
          payment_status: "confirmed",
          environment: "sandbox",
        },
        error: null,
      };
      mock.results = values;
      expect((await readOrderDeliveries("order", "owner")).items[0]?.status).toBe(
        "awaiting_delivery",
      );
    },
  );
  it("keeps invalid canonical content pending rather than using legacy metadata", async () => {
    const values = fixture();
    values[2] = {
      data: [
        {
          id: "delivery",
          order_item_id: "item",
          status: "delivered",
          environment: "sandbox",
          secure_payload: { value: null, credencial: "FICTICIO" },
          inventory_item_id: null,
        },
      ],
      error: null,
    };
    mock.results = values;
    expect((await readOrderDeliveries("order", "owner")).items[0]?.value).toBeNull();
  });
});
