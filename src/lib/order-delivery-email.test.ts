import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ from: vi.fn() }));
const send = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: send }));

import { sendPendingDeliveryEmails } from "./order-delivery-email.server";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";

// Real table names and real column shapes; only the transport is faked, so the
// single-send rule and the opt-out rule are exercised end to end.
function makeDb(tables: Record<string, any[]>) {
  db.from.mockImplementation((name: string) => {
    let rows = tables[name] ?? [];
    const b: any = {};
    const filter = (pred: (r: any) => boolean) => {
      rows = rows.filter(pred);
      return b;
    };
    b.select = () => b;
    b.in = (col: string, vals: any[]) => filter((r) => vals.includes(r[col]));
    b.eq = (col: string, v: any) => filter((r) => r[col] === v);
    b.gte = () => b;
    // Mirrors the real query's scope clause: keep rows delivered after the cutoff
    // or named in the backfill list, so the fake can't hide a scope mistake.
    b.or = (expr: string) => {
      const cut = /updated_at\.gte\."?([^",]+)"?/.exec(expr)?.[1];
      const nums = (/order_number\.in\.\(([^)]*)\)/.exec(expr)?.[1] ?? "")
        .split(",")
        .filter(Boolean)
        .map(Number);
      return filter(
        (r) => (!!cut && (r.updated_at ?? "") >= cut) || nums.includes(Number(r.order_number)),
      );
    };
    b.order = () => b;
    b.limit = () => b;
    b.maybeSingle = async () => ({ data: rows[0] ?? null, error: null });
    b.insert = async (row: any) => {
      (tables[name] ??= []).push(row);
      return { error: null };
    };
    b.then = (res: any) => res({ data: rows, error: null });
    return b;
  });
}

const deliveredOrder = [
  {
    id: ORDER_ID,
    order_number: 123,
    user_id: USER_ID,
    status: "completed",
    payment_status: "confirmed",
    updated_at: new Date().toISOString(),
  },
];

beforeEach(() => {
  send.mockReset();
  db.from.mockReset();
});

describe("aviso de entrega por e-mail", () => {
  it("envia uma única vez para o comprador do pedido entregue", async () => {
    makeDb({
      orders: deliveredOrder,
      order_events: [],
      profiles: [
        {
          user_id: USER_ID,
          email: "buyer@example.com",
          display_name: "Kauana",
          username: "kau",
          is_qa_account: false,
        },
      ],
      customer_preferences: [],
    });
    send.mockResolvedValue({ sent: true });

    const out = await sendPendingDeliveryEmails();

    const call = send.mock.calls[0];
    expect(call?.[0]).toBe("order-delivered");
    expect(call?.[1]).toBe("buyer@example.com");
    expect(call?.[2]?.idempotencyKey).toBe(`order-delivered-${ORDER_ID}`);
    expect(out).toMatchObject({ sent: 1, skipped: 0, stoppedEarly: false });
  });

  it("não envia de novo quando o pedido já tem o aviso registrado", async () => {
    makeDb({
      orders: deliveredOrder,
      order_events: [{ order_id: ORDER_ID, event_type: "delivery_email_sent" }],
      profiles: [],
      customer_preferences: [],
    });

    const out = await sendPendingDeliveryEmails();

    expect(send).not.toHaveBeenCalled();
    expect(out).toMatchObject({ evaluated: 0, sent: 0 });
  });

  it("respeita o cliente que desativou e-mail de pedidos", async () => {
    makeDb({
      orders: deliveredOrder,
      order_events: [],
      profiles: [
        {
          user_id: USER_ID,
          email: "buyer@example.com",
          display_name: "Kauana",
          username: "kau",
          is_qa_account: false,
        },
      ],
      customer_preferences: [{ user_id: USER_ID, email_orders: false }],
    });

    const out = await sendPendingDeliveryEmails();

    expect(send).not.toHaveBeenCalled();
    expect(out).toMatchObject({ sent: 0, skipped: 1 });
  });

  it("não marca o pedido quando o envio falha, para tentar de novo no próximo minuto", async () => {
    const tables = {
      orders: deliveredOrder,
      order_events: [] as any[],
      profiles: [
        {
          user_id: USER_ID,
          email: "buyer@example.com",
          display_name: "Kauana",
          username: "kau",
          is_qa_account: false,
        },
      ],
      customer_preferences: [],
    };
    makeDb(tables);
    send.mockRejectedValue(new Error("domain_not_verified"));

    const out = await sendPendingDeliveryEmails();

    expect(out).toMatchObject({ sent: 0, skipped: 0, stoppedEarly: true });
    expect(tables.order_events).toEqual([]);
  });

  it("não avisa um pedido entregue antes desta regra existir", async () => {
    makeDb({
      orders: [
        {
          id: ORDER_ID,
          order_number: 118,
          user_id: USER_ID,
          status: "completed",
          payment_status: "confirmed",
          updated_at: "2026-10-30T20:24:00.000Z",
        },
      ],
      order_events: [],
      profiles: [
        {
          user_id: USER_ID,
          email: "buyer@example.com",
          display_name: "Kauana",
          username: "kau",
          is_qa_account: false,
        },
      ],
      customer_preferences: [],
    });

    const out = await sendPendingDeliveryEmails();

    expect(send).not.toHaveBeenCalled();
    expect(out).toMatchObject({ evaluated: 0, sent: 0, skipped: 0 });
  });

  it("reavisa o pedido #123, entregue antes da regra e pedido pela dona", async () => {
    makeDb({
      orders: [
        {
          id: ORDER_ID,
          order_number: 123,
          user_id: USER_ID,
          status: "completed",
          payment_status: "confirmed",
          updated_at: "2026-11-03T00:24:00.000Z",
        },
      ],
      order_events: [],
      profiles: [
        {
          user_id: USER_ID,
          email: "buyer@example.com",
          display_name: "Luan",
          username: "luan",
          is_qa_account: false,
        },
      ],
      customer_preferences: [],
    });
    send.mockResolvedValue({ sent: true });

    const out = await sendPendingDeliveryEmails();

    expect(send).toHaveBeenCalledTimes(1);
    expect(out).toMatchObject({ sent: 1, skipped: 0 });
  });
});
