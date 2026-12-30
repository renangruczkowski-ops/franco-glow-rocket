import { createServerFn } from "@tanstack/react-start";
import { requestIp } from "@/lib/request-ip";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import { storedSupportStatus, supportStatusPatch } from "./support-status";

type Db = Awaited<ReturnType<typeof admin>>;

async function audit(
  db: Db,
  actor: string,
  action: string,
  entityType: string,
  entityId: string | null,
  after: unknown,
  reason?: string,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: entityType,
    entity_id: entityId,
    before_data: null as never,
    after_data: after as never,
    reason: reason ?? null,
  });
}

/* ---------------- Ficha do cliente ---------------- */

export const getCustomerDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "customers:read");
    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("*")
      .eq("user_id", data.userId)
      .maybeSingle();
    // Falha de consulta ≠ cliente inexistente: erro explícito primeiro.
    if (profileError) throw new Error("Não foi possível carregar a ficha do cliente.");
    if (!profile) throw new Error("Cliente não encontrado.");
    const [orders, wallet, points, tickets, notes, tags, referrals] = await Promise.all([
      db
        .from("orders")
        .select("id,order_number,status,payment_status,total_cents,environment,created_at")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("wallet_ledger")
        .select(
          "id,entry_type,real_amount_cents,promo_amount_cents,real_balance_after_cents,promo_balance_after_cents,environment,description,adjustment_reason,actor_admin_id,created_at",
        )
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(500),
      db
        .from("loyalty_points_ledger")
        .select("id,points,kind,description,created_at")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("support_tickets")
        .select("id,ticket_number,subject,status,priority,created_at")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("customer_notes")
        .select("id,body,created_at,author_user_id")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(50),
      db.from("customer_tags").select("id,tag").eq("user_id", data.userId).order("tag"),
      db
        .from("referrals")
        .select("id,status,created_at")
        .eq("referrer_user_id", data.userId)
        .limit(50),
    ]);
    // Qualquer leitura falhada aborta: ficha parcial nunca é exibida como completa.
    if ([orders, wallet, points, tickets, notes, tags, referrals].some((r) => r.error))
      throw new Error("Não foi possível carregar a ficha do cliente.");
    const orderRows = orders.data ?? [];
    const paid = orderRows.filter(
      (o) => o.payment_status === "confirmed" && (o.environment ?? "production") !== "sandbox",
    );
    const { data: subs, error: subsError } = await db
      .from("proxy_subscriptions")
      .select(
        "id,number,status,location,protocol,plan_snapshot,cycle_start,cycle_end,auto_renew,is_qa,external_id,created_at",
      )
      .eq("owner_id", data.userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (subsError) throw new Error("Não foi possível carregar a ficha do cliente.");
    const subRows = subs ?? [];
    const subIds = subRows.map((s) => s.id);
    const [renewRes, credRes] = subIds.length
      ? await Promise.all([
          db
            .from("proxy_fulfillment_events" as never)
            .select(
              "id,from_state,to_state,reason,created_at,proxy_fulfillments!inner(subscription_id)" as never,
            )
            .in("proxy_fulfillments.subscription_id" as never, subIds as never)
            .order("created_at" as never, { ascending: false })
            .limit(50),
          db
            .from("admin_audit_log")
            .select("id,actor_user_id,entity_id,created_at")
            .eq("action", "proxy_credentials.reveal")
            .in("entity_id", subIds)
            .order("created_at", { ascending: false })
            .limit(50),
        ])
      : [
          { data: [], error: null },
          { data: [], error: null },
        ];
    if (renewRes.error || credRes.error)
      throw new Error("Não foi possível carregar a ficha do cliente.");
    const renewEvents = renewRes.data;
    const credAudit = credRes.data;
    const { data: superRow, error: superError } = await db
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "super_admin")
      .maybeSingle();
    if (superError) throw new Error("Não foi possível carregar a ficha do cliente.");
    const isSuper = Boolean(superRow);
    const ledger = wallet.data ?? [];
    const latest = (env: string) => ledger.find((w) => (w.environment ?? "production") === env);
    const prodRows = ledger.filter((w) => (w.environment ?? "production") === "production");
    const finance = {
      realCents: Number(latest("production")?.real_balance_after_cents ?? 0),
      promoCents: Number(latest("production")?.promo_balance_after_cents ?? 0),
      sandboxCents: Number(latest("sandbox")?.real_balance_after_cents ?? 0),
      sandboxPromoCents: Number(latest("sandbox")?.promo_balance_after_cents ?? 0),
      topupsCents: prodRows
        .filter((w) => w.entry_type === "topup" || w.entry_type === "deposit")
        .reduce((a, w) => a + Number(w.real_amount_cents), 0),
      spentCents: Math.abs(
        prodRows
          .filter((w) => w.entry_type === "purchase")
          .reduce((a, w) => a + Number(w.real_amount_cents), 0),
      ),
      refundsCents: prodRows
        .filter((w) => /refund|estorno/.test(String(w.entry_type)))
        .reduce((a, w) => a + Number(w.real_amount_cents), 0),
      manual: ledger.filter((w) => w.entry_type === "admin_adjustment"),
    };
    let adminView: Record<string, any> | null = null; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (isSuper === true) {
      const [secRes, roleRes, actsRes, createdRes, couponsRes, auditRes] = await Promise.all([
        db.rpc("admin_account_security_service" as never, { p_user: data.userId } as never),
        db.from("user_roles").select("role,created_at,created_by").eq("user_id", data.userId),
        db
          .from("security_activities")
          .select("event_type,summary,status,masked_ip,user_agent,created_at")
          .eq("user_id", data.userId)
          .order("created_at", { ascending: false })
          .limit(100),
        db
          .from("admin_audit_log")
          .select("actor_user_id,created_at")
          .eq("action", "user.create")
          .eq("entity_id", data.userId)
          .maybeSingle(),
        db
          .from("coupon_redemptions")
          .select("coupon_id,discount_cents,created_at")
          .eq("user_id", data.userId),
        db
          .from("admin_audit_log")
          .select("action,actor_user_id,reason,created_at,after_data")
          .or(`entity_id.eq.${data.userId},after_data->>target_user_id.eq.${data.userId}`)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      if ([secRes, roleRes, actsRes, createdRes, couponsRes, auditRes].some((r) => r.error))
        throw new Error("Não foi possível carregar a ficha do cliente.");
      const sec = secRes.data;
      const roleRows = roleRes.data;
      const acts = actsRes.data;
      const created = createdRes.data;
      const coupons = couponsRes.data;
      const auditAbout = auditRes.data;
      const secInfo = (sec ?? {}) as Record<string, unknown>;
      const actorIds = [
        ...new Set(
          [
            created?.actor_user_id,
            ...(auditAbout ?? []).map((a) => a.actor_user_id),
            ...finance.manual.map((m) => m.actor_admin_id),
          ].filter(Boolean),
        ),
      ] as string[];
      const { data: actors } = actorIds.length
        ? await db.from("profiles").select("user_id,username,email").in("user_id", actorIds)
        : { data: [] };
      const nameOf = (id: string | null | undefined) => {
        const a = (actors ?? []).find((x) => x.user_id === id);
        return a ? `${a.username} (${a.email})` : id ? `…${id.slice(-6)}` : "—";
      };
      const origin = created
        ? { kind: "Admin", by: nameOf(created.actor_user_id), at: created.created_at }
        : profile.is_qa_account
          ? { kind: "QA/teste", by: null, at: null }
          : { kind: "Cadastro público", by: null, at: null };
      const timeline: Array<{ at: string; label: string }> = [];
      if (secInfo["created_at"])
        timeline.push({
          at: String(secInfo["created_at"]),
          label: `Conta criada (${origin.kind}${origin.by ? ` por ${origin.by}` : ""})`,
        });
      if (secInfo["email_confirmed_at"])
        timeline.push({ at: String(secInfo["email_confirmed_at"]), label: "E-mail confirmado" });
      for (const m of (secInfo["mfa"] as
        Array<{ type: string; status: string; created_at: string }> | undefined) ?? [])
        timeline.push({ at: m.created_at, label: `2FA ${m.type} cadastrado (${m.status})` });
      for (const a of acts ?? [])
        timeline.push({
          at: a.created_at,
          label: `${a.summary ?? a.event_type}${a.masked_ip ? ` · IP ${a.masked_ip}` : ""}`,
        });
      for (const s2 of (secInfo["sessions"] as
        Array<{ created_at: string; ip: string | null }> | undefined) ?? [])
        timeline.push({
          at: s2.created_at,
          label: `Sessão iniciada${s2.ip ? ` · IP ${s2.ip}` : ""}`,
        });
      for (const o of orderRows)
        timeline.push({
          at: o.created_at,
          label: `Pedido #${o.order_number} criado · ${o.status}`,
        });
      for (const p2 of subRows)
        timeline.push({
          at: p2.created_at,
          label: `Proxy PX-${String(p2.number).padStart(6, "0")} criada · ${p2.status}`,
        });
      for (const w of ledger)
        timeline.push({
          at: w.created_at,
          label: `${w.entry_type === "admin_adjustment" ? `Saldo alterado por ${nameOf(w.actor_admin_id)}` : w.entry_type} · ${(w.environment ?? "production") === "sandbox" ? "Sandbox" : "Produção"} · ${(Number(w.real_amount_cents) / 100).toFixed(2)}${w.adjustment_reason ? ` · ${w.adjustment_reason}` : ""}`,
        });
      for (const a of auditAbout ?? [])
        if (a.action !== "wallet.adjust")
          timeline.push({
            at: a.created_at,
            label: `Admin: ${a.action} por ${nameOf(a.actor_user_id)}${a.reason ? ` · ${a.reason}` : ""}`,
          });
      timeline.sort((a, b) => b.at.localeCompare(a.at));
      adminView = JSON.parse(
        JSON.stringify({
          security: secInfo,
          roles: roleRows ?? [],
          activities: acts ?? [],
          origin,
          coupons: coupons ?? [],
          timeline,
          manualBy: finance.manual.map((m) => ({ ...m, actor: nameOf(m.actor_admin_id) })),
        }),
      );
    }
    // Documentos sempre mascarados, inclusive para Super Admin (número completo não é necessário na ficha).
    const safeProfile = {
      ...profile,
      cpf: profile.cpf
        ? `***.${String(profile.cpf).slice(3, 6)}.${String(profile.cpf).slice(6, 9)}-**`
        : null,
    };
    const { loadIdentityState } = await import("@/lib/identity.server");
    const { supabaseAdmin: idDb } = await import("@/integrations/supabase/client.server");
    const identity = await loadIdentityState(idDb as never, data.userId);
    return {
      identity,
      profile: safeProfile,
      finance: { ...finance, manual: finance.manual.length },
      adminView,
      orders: orderRows,
      wallet: ledger.slice(0, 20),
      points: points.data ?? [],
      tickets: tickets.data ?? [],
      notes: notes.data ?? [],
      tags: tags.data ?? [],
      referrals: referrals.data ?? [],
      proxies: subRows.map((s) => ({
        id: s.id,
        number: s.number,
        status: s.status,
        location: s.location,
        protocol: s.protocol,
        kind: String((s.plan_snapshot as { product_kind?: string } | null)?.product_kind ?? ""),
        cycleStart: s.cycle_start,
        cycleEnd: s.cycle_end,
        autoRenew: s.auto_renew,
        isQa: s.is_qa,
        hasSupplier: Boolean(s.external_id),
        createdAt: s.created_at,
      })),
      proxyEvents: (
        (renewEvents ?? []) as unknown as {
          id: string;
          from_state: string | null;
          to_state: string;
          reason: string | null;
          created_at: string;
          proxy_fulfillments: { subscription_id: string };
        }[]
      ).map((e) => ({
        id: e.id,
        subscriptionId: e.proxy_fulfillments.subscription_id,
        from: e.from_state,
        to: e.to_state,
        reason: e.reason,
        at: e.created_at,
      })),
      credentialReads: (credAudit ?? []).map((a) => ({
        id: a.id,
        actor: a.actor_user_id,
        subscriptionId: a.entity_id,
        at: a.created_at,
      })),
      summary: {
        paidOrders: paid.length,
        spentCents: paid.reduce((sum, o) => sum + o.total_cents, 0),
        pointsBalance: (points.data ?? []).reduce((sum, p) => sum + p.points, 0),
      },
    };
  });

export const addCustomerNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ userId: z.string().uuid(), body: z.string().trim().min(2).max(2000) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "customers:notes");
    const { error } = await db
      .from("customer_notes")
      .insert({ user_id: data.userId, body: data.body, author_user_id: context.userId });
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "customer.note.add", "customer", data.userId, {
      length: data.body.length,
    });
    return { ok: true };
  });

export const setCustomerTag = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        tag: z.string().trim().min(2).max(40),
        remove: z.boolean().default(false),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "customers:notes");
    if (data.remove) {
      await db.from("customer_tags").delete().eq("user_id", data.userId).eq("tag", data.tag);
    } else {
      const { error } = await db
        .from("customer_tags")
        .insert({ user_id: data.userId, tag: data.tag, created_by: context.userId });
      if (error && !error.message.includes("duplicate")) throw new Error(error.message);
    }
    await audit(
      db,
      context.userId,
      data.remove ? "customer.tag.remove" : "customer.tag.add",
      "customer",
      data.userId,
      { tag: data.tag },
    );
    return { ok: true };
  });

/* ---------------- Suporte ---------------- */

export const listSupportTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        status: z.string().trim().max(30).default("all"),
        priority: z.string().trim().max(30).default("all"),
        page: z.number().int().min(1).default(1),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "support:read");
    const pageSize = 20;
    let query = db
      .from("support_tickets")
      .select(
        "id,ticket_number,user_id,subject,status,priority,category,assigned_to,created_at,last_reply_at",
        { count: "exact" },
      );
    if (data.status !== "all") query = query.eq("status", storedSupportStatus(data.status));
    if (data.priority !== "all") query = query.eq("priority", data.priority);
    const from = (data.page - 1) * pageSize;
    const {
      data: tickets,
      count,
      error,
    } = await query.order("created_at", { ascending: false }).range(from, from + pageSize - 1);
    if (error) throw new Error("Não foi possível carregar os chamados.");

    const userIds = [...new Set((tickets ?? []).map((t) => t.user_id))];
    const { data: profiles } = userIds.length
      ? await db
          .from("profiles")
          .select("user_id,username,display_name,email")
          .in("user_id", userIds)
      : {
          data: [] as Array<{
            user_id: string;
            username: string | null;
            display_name: string | null;
            email: string | null;
          }>,
        };
    const map = new Map((profiles ?? []).map((p) => [p.user_id, p]));

    const [openCount, quickReplies] = await Promise.all([
      db
        .from("support_tickets")
        .select("id", { count: "exact", head: true })
        .in("status", ["open", "in_progress", "waiting_customer"]),
      db
        .from("support_quick_replies")
        .select("id,title,body,active,sort_order")
        .order("sort_order"),
    ]);

    return {
      total: count ?? 0,
      openCount: openCount.count ?? 0,
      quickReplies: quickReplies.data ?? [],
      tickets: (tickets ?? []).map((t) => {
        const profile = map.get(t.user_id);
        return {
          ...t,
          customer: profile?.display_name || profile?.username || "Cliente",
          customerEmail: profile?.email ?? "",
        };
      }),
    };
  });

export const getTicketThread = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "support:read");
    const { data: ticket } = await db
      .from("support_tickets")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (!ticket) throw new Error("Chamado não encontrado.");
    const { data: messages, error: msgError } = await db
      .from("support_messages")
      .select("id,sender_kind,body,created_at")
      .eq("ticket_id", data.id)
      .order("created_at");
    if (msgError) throw new Error("Não foi possível carregar as mensagens.");
    // Lido só por ESTE atendente e só até a última mensagem carregada.
    const until = messages?.length ? messages[messages.length - 1]!.created_at : ticket.created_at;
    await db.rpc(
      "support_mark_read_service" as never,
      { p_user: context.userId, p_ticket: data.id, p_until: until } as never,
    );
    return { ticket, messages: messages ?? [] };
  });

export const replyTicketAsAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), body: z.string().trim().min(2).max(4000) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "support:write");
    const { data: ticket } = await db
      .from("support_tickets")
      .select("id,user_id,status,ticket_number")
      .eq("id", data.id)
      .maybeSingle();
    if (!ticket) throw new Error("Chamado não encontrado.");
    const { error } = await db.from("support_messages").insert({
      ticket_id: data.id,
      sender_user_id: context.userId,
      sender_kind: "agent",
      body: data.body,
    });
    if (error) throw new Error(error.message);
    await db
      .from("support_tickets")
      .update({ status: "waiting_customer", last_reply_at: new Date().toISOString() })
      .eq("id", data.id);
    await db.from("notifications").insert({
      user_id: ticket.user_id,
      title: `Resposta no chamado #${ticket.ticket_number}`,
      body: "Nossa equipe respondeu seu chamado.",
      kind: "support",
      link: "/dashboard/suporte",
    });
    await audit(db, context.userId, "support.reply", "ticket", data.id, {
      length: data.body.length,
    });
    return { ok: true };
  });

export const updateTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z
          .enum(["open", "in_progress", "pending", "waiting_customer", "resolved", "closed"])
          .optional(),
        priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
        assignToMe: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "support:write");
    const patch: {
      status?: string;
      closed_at?: string | null;
      priority?: string;
      assigned_to?: string;
    } = {};
    if (data.status)
      Object.assign(patch, supportStatusPatch(data.status, new Date().toISOString()));
    if (data.priority) patch.priority = data.priority;
    if (data.assignToMe) patch.assigned_to = context.userId;
    if (Object.keys(patch).length === 0) return { ok: true };
    const { error } = await db.from("support_tickets").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "support.update", "ticket", data.id, patch);
    return { ok: true };
  });

export const saveQuickReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        title: z.string().trim().min(2).max(120),
        body: z.string().trim().min(2).max(2000),
        active: z.boolean().default(true),
        sortOrder: z.number().int().min(0).max(999).default(0),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await admin(context, "support:write");
    const row = {
      title: data.title,
      body: data.body,
      active: data.active,
      sort_order: data.sortOrder,
    };
    const result = data.id
      ? await db.from("support_quick_replies").update(row).eq("id", data.id)
      : await db.from("support_quick_replies").insert(row);
    if (result.error) throw new Error(result.error.message);
    await audit(
      db,
      context.userId,
      "support.quick_reply.save",
      "quick_reply",
      data.id ?? null,
      row,
    );
    return { ok: true };
  });

export const deleteQuickReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "support:write");
    const { error } = await db.from("support_quick_replies").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await audit(db, context.userId, "support.quick_reply.delete", "quick_reply", data.id, null);
    return { ok: true };
  });

/* ---------------- Métricas reais de atendimento ---------------- */

export const getSupportMetrics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "support:read");
    const { data: tickets } = await db
      .from("support_tickets")
      .select("status,created_at,closed_at,priority")
      .limit(5000);
    const rows = tickets ?? [];
    const closed = rows.filter((t) => t.closed_at);
    const avgHours = closed.length
      ? closed.reduce(
          (sum, t) => sum + (new Date(t.closed_at!).getTime() - new Date(t.created_at).getTime()),
          0,
        ) /
        closed.length /
        3600000
      : null;
    return {
      total: rows.length,
      open: rows.filter((t) => ["open", "in_progress", "waiting_customer"].includes(t.status))
        .length,
      resolved: closed.length,
      urgent: rows.filter((t) => t.priority === "urgent").length,
      averageResolutionHours: avgHours === null ? null : Math.round(avgHours * 10) / 10,
    };
  });

/** Chamados com conteúdo não lido pelo atendente da sessão (cada chamado conta uma vez; sem conteúdo). */
export const getSupportUnread = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "support:read");
    const { data, error } = await db.rpc(
      "support_unread_service" as never,
      { p_user: context.userId } as never,
    );
    if (error) throw new Error("Não foi possível consultar chamados não lidos.");
    const rows = (data ?? []) as Array<{ ticket_id: string; kind: "new" | "message" }>;
    return {
      count: rows.length,
      byTicket: Object.fromEntries(rows.map((r) => [r.ticket_id, r.kind])) as Record<
        string,
        "new" | "message"
      >,
    };
  });
