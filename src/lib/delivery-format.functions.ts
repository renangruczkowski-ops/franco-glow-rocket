import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/lib/admin-command.functions";
import { requestIp } from "@/lib/request-ip";

const fieldSchema = z.object({
  label: z.string().trim().min(1).max(40),
  protected: z.boolean(),
  required: z.boolean().default(true),
  kind: z.enum(["text", "link"]).default("text"),
});

const formatSchema = z
  .object({
    productId: z.number().int().positive(),
    separator: z.string().min(1).max(5),
    unitSeparator: z.string().max(10).nullable(),
    unitType: z.string().trim().max(40).nullable(),
    fields: z.array(fieldSchema).min(1).max(20),
    confirmed: z.boolean(),
  })
  .refine(
    (v) => new Set(v.fields.map((f) => f.label.toLowerCase())).size === v.fields.length,
    "Nomes de campo repetidos.",
  )
  .refine(
    (v) => !v.confirmed || v.fields.every((f) => !f.label.includes(v.separator)),
    "Nenhum campo pode conter o separador.",
  );

type SavedFormat = z.infer<typeof formatSchema>;

/** Conteúdo que define a versão: qualquer mudança real gera uma versão nova. */
function versionKey(v: {
  separator: string;
  unitSeparator: string | null;
  unitType: string | null;
  fields: unknown;
  confirmed: boolean;
}) {
  return JSON.stringify({
    s: v.separator,
    u: v.unitSeparator ?? null,
    t: v.unitType ?? null,
    f: v.fields,
    c: v.confirmed,
  });
}

/** Formato confirmado das unidades por produto (somente apresentação em "Ver produto"; entregas não mudam). */
export const getDeliveryFormat = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ productId: z.number().int().positive() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:read");
    const { data: row } = await db
      .from("product_delivery_formats")
      .select("separator,unit_separator,unit_type,version,fields,confirmed,updated_at")
      .eq("product_id", data.productId)
      .maybeSingle();
    return row
      ? {
          separator: row.separator,
          unitSeparator: row.unit_separator ?? null,
          unitType: row.unit_type ?? null,
          version: row.version,
          fields: row.fields as Array<{
            label: string;
            protected: boolean;
            required?: boolean;
            kind?: "text" | "link";
          }>,
          confirmed: row.confirmed,
          updatedAt: row.updated_at,
        }
      : null;
  });

export const saveDeliveryFormat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => formatSchema.parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { data: before } = await db
      .from("product_delivery_formats")
      .select("separator,unit_separator,unit_type,version,fields,confirmed")
      .eq("product_id", data.productId)
      .maybeSingle();
    const next: SavedFormat = data;
    // Versão nova só quando o conteúdo muda; salvar sem alterar nada mantém a versão atual.
    const changed =
      !before ||
      versionKey(next) !==
        versionKey({
          separator: before.separator,
          unitSeparator: before.unit_separator ?? null,
          unitType: before.unit_type ?? null,
          fields: before.fields,
          confirmed: before.confirmed,
        });
    const version = changed ? (before?.version ?? 0) + 1 : (before?.version ?? 1);
    const { error } = await db.from("product_delivery_formats").upsert({
      product_id: data.productId,
      separator: data.separator,
      unit_separator: data.unitSeparator || null,
      unit_type: data.unitType || null,
      fields: data.fields as never,
      confirmed: data.confirmed,
      version,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Não foi possível salvar o formato.");
    // Auditoria sem valores sensíveis: só a estrutura do formato (nomes de campos e separadores).
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "product.delivery_format.save",
      entity_type: "product",
      entity_id: String(data.productId),
      before_data: before as never,
      after_data: { ...data, version } as never,
    });
    return { ok: true, version, changed };
  });

const modelSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    separator: z.string().min(1).max(5),
    unitSeparator: z.string().max(10).nullable(),
    unitType: z.string().trim().max(40).nullable(),
    fields: z.array(fieldSchema).min(1).max(20),
  })
  .refine(
    (v) => new Set(v.fields.map((f) => f.label.toLowerCase())).size === v.fields.length,
    "Nomes de campo repetidos.",
  )
  .refine(
    (v) => v.fields.every((f) => !f.label.includes(v.separator)),
    "Nenhum campo pode conter o separador.",
  );

/** Modelos de formato reutilizáveis (delivery_format_models): só modelos; aplicar a um produto continua sendo escolha explícita + confirmação. */
export const listDeliveryFormatModels = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin(context, "catalog:read");
    const { data, error } = await db
      .from("delivery_format_models")
      .select("id,name,unit_type,separator,unit_separator,fields")
      .order("name");
    if (error) throw new Error("Não foi possível carregar os modelos.");
    return (data ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      unitType: r.unit_type ?? null,
      separator: r.separator,
      unitSeparator: r.unit_separator ?? null,
      fields: r.fields as Array<{
        label: string;
        protected: boolean;
        required?: boolean;
        kind?: "text" | "link";
      }>,
    }));
  });

export const createDeliveryFormatModel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => modelSchema.parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { data: row, error } = await db
      .from("delivery_format_models")
      .insert({
        name: data.name,
        unit_type: data.unitType || null,
        separator: data.separator,
        unit_separator: data.unitSeparator || null,
        fields: data.fields as never,
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error("Não foi possível salvar o modelo.");
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "delivery_format_model.create",
      entity_type: "delivery_format_model",
      entity_id: row.id,
      before_data: null,
      after_data: data as never,
    });
    return { ok: true, id: row.id };
  });

export const deleteDeliveryFormatModel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const db = await admin(context, "catalog:write");
    const { data: before } = await db
      .from("delivery_format_models")
      .select("id,name,unit_type,separator,unit_separator,fields")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) throw new Error("Modelo não encontrado.");
    const { error } = await db.from("delivery_format_models").delete().eq("id", data.id);
    if (error) throw new Error("Não foi possível remover o modelo.");
    await db.from("admin_audit_log").insert({
      ip: await requestIp(),
      actor_user_id: context.userId,
      action: "delivery_format_model.delete",
      entity_type: "delivery_format_model",
      entity_id: data.id,
      before_data: before as never,
      after_data: null,
    });
    return { ok: true };
  });
