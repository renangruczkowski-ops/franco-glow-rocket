import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireContentAdmin } from "@/lib/section-visibility.functions";
import { requestIp } from "@/lib/request-ip";
import {
  abbreviateName,
  averageRating,
  feedbackErrorMessage,
  QUESTION_MAX,
  QUESTION_MIN,
  REVIEW_COMMENT_MAX,
  type ProductFeedback,
} from "@/lib/product-feedback";

const productInput = z.object({ productId: z.number().int().positive() });

async function authorNames(db: { from: (t: "profiles") => any }, ids: string[]) {
  const map = new Map<string, string>();
  if (ids.length === 0) return map;
  const { data } = await db
    .from("profiles")
    .select("user_id, display_name, username")
    .in("user_id", ids);
  for (const row of (data ?? []) as Array<{
    user_id: string;
    display_name: string | null;
    username: string | null;
  }>)
    map.set(row.user_id, abbreviateName(row.display_name || row.username));
  return map;
}

/** Leitura pública: só avaliações aprovadas e perguntas respondidas/publicadas, com nome abreviado. */
export const getProductFeedback = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => productInput.parse(d))
  .handler(async ({ data }): Promise<ProductFeedback> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [reviews, questions] = await Promise.all([
      supabaseAdmin
        .from("product_reviews")
        .select("id, rating, comment, user_id, created_at")
        .eq("product_id", data.productId)
        .eq("status", "approved")
        .order("created_at", { ascending: false })
        .limit(100),
      supabaseAdmin
        .from("product_questions")
        .select("id, question, answer, user_id, created_at, answered_at")
        .eq("product_id", data.productId)
        .eq("status", "published")
        .order("answered_at", { ascending: false })
        .limit(100),
    ]);
    if (reviews.error || questions.error)
      throw new Error("Não foi possível carregar avaliações e perguntas.");
    const names = await authorNames(supabaseAdmin, [
      ...new Set([...(reviews.data ?? []), ...(questions.data ?? [])].map((r) => r.user_id)),
    ]);
    const list = reviews.data ?? [];
    return {
      reviews: list.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        author: names.get(r.user_id) ?? "Cliente Franco",
        createdAt: r.created_at,
      })),
      average: averageRating(list.map((r) => r.rating)),
      count: list.length,
      questions: (questions.data ?? []).map((q) => ({
        id: q.id,
        question: q.question,
        answer: q.answer ?? "",
        author: names.get(q.user_id) ?? "Cliente Franco",
        createdAt: q.created_at,
        answeredAt: q.answered_at,
      })),
    };
  });

/** Dados do próprio cliente: perguntas enviadas, avaliação feita e pedidos que liberam avaliação. */
export const getMyProductFeedback = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => productInput.parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [questions, review, items] = await Promise.all([
      context.supabase
        .from("product_questions")
        .select("id, question, answer, status, created_at")
        .eq("product_id", data.productId)
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false }),
      context.supabase
        .from("product_reviews")
        .select("id, rating, comment, status")
        .eq("product_id", data.productId)
        .eq("user_id", context.userId)
        .maybeSingle(),
      supabaseAdmin
        .from("order_items")
        .select("order_id, orders!inner(user_id)")
        .eq("product_id", data.productId)
        .eq("orders.user_id", context.userId)
        .limit(50),
    ]);
    if (questions.error || review.error || items.error)
      throw new Error("Não foi possível carregar seus dados deste produto.");
    let eligibleOrderId: string | null = null;
    if (!review.data) {
      for (const orderId of [...new Set((items.data ?? []).map((i) => i.order_id))]) {
        const { data: ok } = await supabaseAdmin.rpc("product_review_eligible", {
          _user: context.userId,
          _product: data.productId,
          _order: orderId,
        });
        if (ok) {
          eligibleOrderId = orderId;
          break;
        }
      }
    }
    return { questions: questions.data ?? [], review: review.data, eligibleOrderId };
  });

export const askProductQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    productInput
      .extend({ question: z.string().trim().min(QUESTION_MIN).max(QUESTION_MAX) })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: product } = await supabaseAdmin
      .from("products")
      .select("id")
      .eq("id", data.productId)
      .eq("visible", true)
      .is("archived_at", null)
      .maybeSingle();
    if (!product) throw new Error("Produto indisponível.");
    const { error } = await supabaseAdmin
      .from("product_questions")
      .insert({ product_id: data.productId, user_id: context.userId, question: data.question });
    if (error) throw new Error(feedbackErrorMessage(error.message));
    return { ok: true };
  });

export const submitProductReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    productInput
      .extend({
        orderId: z.string().uuid(),
        rating: z.number().int().min(1).max(5),
        comment: z.string().trim().max(REVIEW_COMMENT_MAX),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("product_reviews").insert({
      product_id: data.productId,
      order_id: data.orderId,
      user_id: context.userId,
      rating: data.rating,
      comment: data.comment,
    });
    if (error) throw new Error(feedbackErrorMessage(error.message));
    return { ok: true };
  });

// ---------- Admin ----------

export const adminListProductFeedback = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await requireContentAdmin(context);
    const [reviews, questions] = await Promise.all([
      db
        .from("product_reviews")
        .select(
          "id, product_id, rating, comment, status, moderation_note, created_at, user_id, products(name)",
        )
        .order("created_at", { ascending: false })
        .limit(200),
      db
        .from("product_questions")
        .select("id, product_id, question, answer, status, created_at, user_id, products(name)")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    if (reviews.error || questions.error)
      throw new Error("Não foi possível carregar avaliações e perguntas.");
    const names = await authorNames(db, [
      ...new Set([...(reviews.data ?? []), ...(questions.data ?? [])].map((r) => r.user_id)),
    ]);
    const strip = <T extends { user_id: string; products: { name: string } | null }>(r: T) => {
      const { user_id, products, ...rest } = r;
      return {
        ...rest,
        author: names.get(user_id) ?? "Cliente Franco",
        productName: products?.name ?? "",
      };
    };
    return {
      reviews: (reviews.data ?? []).map(strip),
      questions: (questions.data ?? []).map(strip),
    };
  });

async function audit(
  db: Awaited<ReturnType<typeof requireContentAdmin>>,
  actor: string,
  action: string,
  type: string,
  id: string,
  before: unknown,
  after: unknown,
) {
  await db.from("admin_audit_log").insert({
    ip: await requestIp(),
    actor_user_id: actor,
    action,
    entity_type: type,
    entity_id: id,
    before_data: before as never,
    after_data: after as never,
  });
}

export const adminModerateReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["approved", "hidden"]),
        note: z.string().trim().max(300).default(""),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await requireContentAdmin(context);
    const { data: before } = await db
      .from("product_reviews")
      .select("id, status, moderation_note")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) throw new Error("Avaliação não encontrada.");
    const after = {
      status: data.status,
      moderation_note: data.note || null,
      moderated_by: context.userId,
      moderated_at: new Date().toISOString(),
    };
    const { error } = await db.from("product_reviews").update(after).eq("id", data.id);
    if (error) throw new Error(feedbackErrorMessage(error.message));
    await audit(
      db,
      context.userId,
      `product_review.${data.status}`,
      "product_review",
      data.id,
      before,
      after,
    );
    return { ok: true };
  });

export const adminAnswerQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        answer: z.string().trim().max(2000),
        status: z.enum(["pending", "published", "hidden"]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const db = await requireContentAdmin(context);
    const { data: before } = await db
      .from("product_questions")
      .select("id, answer, status")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) throw new Error("Pergunta não encontrada.");
    const after = {
      answer: data.answer || null,
      status: data.status,
      answered_by: data.answer ? context.userId : null,
      answered_at: data.answer ? new Date().toISOString() : null,
    };
    const { error } = await db.from("product_questions").update(after).eq("id", data.id);
    if (error) throw new Error(feedbackErrorMessage(error.message));
    await audit(
      db,
      context.userId,
      `product_question.${data.status}`,
      "product_question",
      data.id,
      before,
      after,
    );
    return { ok: true };
  });
